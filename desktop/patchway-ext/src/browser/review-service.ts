import { open, OpenerService, Saveable } from '@theia/core/lib/browser';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { BinaryBuffer } from '@theia/core/lib/common/buffer';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { createTwoFilesPatch } from 'diff';
import { Task } from '../common/events.js';
import {
    Change, changesBetween, checkRevert, Decision, isSnapshotId, Manifest, parseManifest, RevertCheck, statusOf,
} from '../common/review.js';
import { compose, decodeText, Hunk, hunksBetween, revertInChanged } from '../common/hunks.js';

export interface ReviewedFile extends Change {
    decision?: Decision;
    /** Bölüm sırası -> karar. */
    hunks: Record<number, Decision>;
}
export interface Review {
    files: ReviewedFile[];
    skipped: number;
    /** Bütün dosyalar karara bağlandıysa görevin sonucu. */
    result?: 'kept' | 'undone';
    /** Bu görevde yapılan son geri almanın zamanı. */
    revertedAt?: string;
}
/** Riskli geri almada kullanıcının seçimi; `undefined` vazgeçmektir. */
export type Risk = Exclude<RevertCheck, 'safe' | 'already'> | 'hunk-changed' | 'kept-hunks';
export type AskRevert = (risk: Risk) => Promise<'revert' | 'diff' | undefined>;

interface Entry {
    decision?: Decision;
    hunks?: Record<number, Decision>;
    backup?: string;
    revertedAt?: string;
}
type Decisions = Record<string, Record<string, Entry>>;
interface Texts { before: string; after: string; hunks: Hunk[] }

const revertedIn = (hunks: Record<number, Decision>) =>
    new Set(Object.keys(hunks).map(Number).filter(i => hunks[i] === 'reverted'));

const EMPTY_HASH = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const normalize = (path: string) => path.replace(/\\/g, '/').toLowerCase();

async function hashOf(bytes: Uint8Array): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Görevlerin değiştirdiği dosyaları anlık görüntülerden okur, tutar veya geri alır. */
@injectable()
export class ReviewService {

    @inject(FileService) protected readonly files: FileService;
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(OpenerService) protected readonly opener: OpenerService;

    /** Görüntüler yazıldıktan sonra değişmez. */
    protected readonly manifests = new Map<string, Manifest>();
    protected saving: Promise<unknown> = Promise.resolve();

    async reviews(root: URI, tasks: Task[]): Promise<Record<string, Review>> {
        const decisions = await this.decisions(root);
        const result: Record<string, Review> = {};
        for (const task of tasks) {
            const before = await this.manifest(root, task.before);
            const after = await this.manifest(root, task.after);
            if (before && after) {
                const made = decisions[task.before!] ?? {};
                const files = changesBetween(before, after).map(change => ({
                    ...change, decision: made[change.path]?.decision, hunks: made[change.path]?.hunks ?? {},
                }));
                const skipped = new Set([...before.skipped, ...after.skipped]).size;
                const revertedAt = Object.values(made).flatMap(entry => entry.revertedAt ?? []).sort().at(-1);
                result[task.id] = { files, skipped, revertedAt, result: statusOf(files.map(file => file.decision)) };
            }
        }
        return result;
    }

    async showDiff(root: URI, change: Change, since: 'task' | 'end' = 'task'): Promise<void> {
        const left = await this.blob(root, (since === 'end' ? change.after : change.before) ?? EMPTY_HASH);
        const file = root.resolve(change.path);
        const right = await this.files.exists(file) ? file : await this.blob(root, EMPTY_HASH);
        const label = `${file.path.base} (${since === 'end' ? 'görevin bitişi' : 'görev öncesi'} ↔ şimdi)`;
        await open(this.opener, DiffUris.encode(left, right, label));
    }

    /** Metin dosyasındaki bölümler; ikili, büyük veya eklenen/silinen dosyada `undefined`. */
    async hunks(root: URI, change: Change): Promise<Hunk[] | undefined> {
        return (await this.texts(root, change))?.hunks;
    }

    /** Görevin bir dosyada yaptığı değişiklik, birleşik fark biçiminde. */
    async patch(root: URI, change: Change): Promise<string> {
        const content = async (hash: string | undefined) => hash ? decodeText(await this.verified(root, hash)) : '';
        const before = await content(change.before);
        const after = await content(change.after);
        return before === undefined || after === undefined
            ? `${change.path}: ikili veya çok büyük dosya, içeriği verilmedi.`
            : createTwoFilesPatch(change.path, change.path, before, after);
    }

    async keepHunk(root: URI, task: Task, change: ReviewedFile, index: number): Promise<void> {
        await this.decideHunk(root, task, change, index, 'kept');
    }

    /** Tek bir bölümü görev öncesine döndürür; dosyanın diğer satırlarına dokunmaz. */
    async revertHunk(root: URI, task: Task, change: ReviewedFile, index: number, ask: AskRevert): Promise<void> {
        const file = root.resolve(change.path);
        this.assertSaved(file);
        const texts = await this.texts(root, change);
        const current = await this.read(file);
        const text = current && decodeText(current);
        if (!texts?.hunks[index] || !current || text === undefined) {
            throw new Error('Bu dosyada bölüm bazında geri alma yapılamıyor. Farkı açıp kontrol et.');
        }
        const reverted = revertedIn(change.hunks);
        const untouched = text === compose(texts.after, texts.hunks, reverted);
        const next = untouched
            ? compose(texts.after, texts.hunks, new Set([...reverted, index]))
            : revertInChanged(text, texts.after, texts.hunks[index]);
        if (next === undefined) {
            throw new Error('Bu bölümün satırları görevden sonra değişmiş; otomatik geri alınamıyor. Farkı açıp elle düzelt.');
        }
        const agentHash = this.agentHash(task, file, change);
        const risk = !untouched ? 'hunk-changed' : task.uncertain ? 'uncertain'
            : agentHash && agentHash !== change.after ? 'changed-during' : undefined;
        const currentHash = await hashOf(current);
        if (risk) {
            const choice = await ask(risk);
            if (choice === 'diff') {
                return this.showDiff(root, change, untouched ? 'task' : 'end');
            }
            if (choice !== 'revert') {
                return;
            }
            this.assertSaved(file);
            const again = await this.read(file);
            if (!again || await hashOf(again) !== currentHash) {
                throw new Error('Dosya bu sırada yine değişti. Farkı kontrol edip yeniden dene.');
            }
        }
        await this.store(root, currentHash, current);
        await this.files.writeFile(file, BinaryBuffer.wrap(new TextEncoder().encode(next)));
        await this.decideHunk(root, task, change, index, 'reverted', currentHash);
    }

    protected async decideHunk(root: URI, task: Task, change: ReviewedFile, index: number, decision: Decision,
        backup?: string): Promise<void> {
        const count = (await this.texts(root, change))?.hunks.length ?? 0;
        await this.decide(root, task, change, previous => {
            const hunks = { ...previous?.hunks, [index]: decision };
            const all = Array.from({ length: count }, (_, i) => hunks[i]);
            const result = statusOf(all);
            return {
                hunks, backup: backup ?? previous?.backup,
                revertedAt: decision === 'reverted' ? new Date().toISOString() : previous?.revertedAt,
                decision: result && (result === 'kept' ? 'kept' : 'reverted'),
            };
        });
    }

    async texts(root: URI, change: Change): Promise<Texts | undefined> {
        if (change.kind !== 'modified') {
            return undefined;
        }
        const before = decodeText(await this.verified(root, change.before!));
        const after = decodeText(await this.verified(root, change.after!));
        return before === undefined || after === undefined
            ? undefined
            : { before, after, hunks: hunksBetween(before, after) };
    }

    protected agentHash(task: Task, file: URI, change: Change): string | undefined {
        const names = [normalize(file.path.fsPath()), normalize(change.path)];
        return Object.entries(task.written).find(([path]) => names.includes(normalize(path)))?.[1];
    }

    keep(root: URI, task: Task, change: Change): Promise<void> {
        return this.decide(root, task, change, previous => ({ ...previous, decision: 'kept' }));
    }

    /** Dosyayı görev öncesine döndürür. Yazmadan önce o anki hali yedeklenir. */
    async revert(root: URI, task: Task, review: Review, change: ReviewedFile, ask: AskRevert): Promise<void> {
        const file = root.resolve(change.path);
        this.assertSaved(file);
        const current = await this.read(file);
        const currentHash = current && await hashOf(current);
        // .gitignore değiştiyse "eklenen" dosya aslında önceden var olabilir.
        const uncertain = task.uncertain
            || (change.kind === 'added' && review.files.some(other => other.path.endsWith('.gitignore')));
        const reverted = revertedIn(change.hunks);
        const texts = reverted.size ? await this.texts(root, change) : undefined;
        const expected = texts && await hashOf(new TextEncoder().encode(compose(texts.after, texts.hunks, reverted)));
        const check = checkRevert(change, currentHash, { agentHash: this.agentHash(task, file, change), uncertain, expected });

        const risk = check === 'safe' && Object.values(change.hunks).includes('kept') ? 'kept-hunks'
            : check === 'safe' || check === 'already' ? undefined : check;
        if (risk) {
            const choice = await ask(risk);
            if (choice === 'diff') {
                return this.showDiff(root, change, risk === 'changed-later' ? 'end' : 'task');
            }
            if (choice !== 'revert') {
                return;
            }
            this.assertSaved(file);
            const again = await this.read(file);
            if ((again && await hashOf(again)) !== currentHash) {
                throw new Error('Dosya bu sırada yine değişti. Farkı kontrol edip yeniden dene.');
            }
        }
        if (check !== 'already') {
            // Hedef içerik okunamıyorsa dosyaya dokunulmaz.
            const target = change.before ? await this.verified(root, change.before) : undefined;
            if (current) {
                await this.store(root, currentHash!, current);
            }
            if (target) {
                await this.files.writeFile(file, BinaryBuffer.wrap(target));
            } else {
                await this.files.delete(file, { useTrash: true });
            }
        }
        await this.decide(root, task, change, previous =>
            ({ ...previous, decision: 'reverted', backup: currentHash, revertedAt: new Date().toISOString() }));
    }

    protected assertSaved(file: URI): void {
        const target = normalize(file.path.fsPath());
        if (this.editors.all.some(widget => normalize(widget.editor.uri.path.fsPath()) === target && Saveable.isDirty(widget))) {
            throw new Error(`${file.path.base} editörde kaydedilmemiş. Önce kaydet veya sekmeyi kapat.`);
        }
    }

    protected async read(file: URI): Promise<Uint8Array | undefined> {
        return await this.files.exists(file) ? (await this.files.readFile(file)).value.buffer : undefined;
    }

    protected blobUri(root: URI, hash: string): URI {
        return root.resolve(`.patchway/blobs/${hash}`);
    }

    protected async blob(root: URI, hash: string): Promise<URI> {
        if (hash === EMPTY_HASH) {
            await this.store(root, hash, new Uint8Array());
        }
        return this.blobUri(root, hash);
    }

    protected async store(root: URI, hash: string, bytes: Uint8Array): Promise<void> {
        if (!await this.files.exists(this.blobUri(root, hash))) {
            await this.files.writeFile(this.blobUri(root, hash), BinaryBuffer.wrap(bytes));
        }
    }

    protected async verified(root: URI, hash: string): Promise<Uint8Array> {
        const bytes = await this.read(this.blobUri(root, hash));
        if (!bytes || await hashOf(bytes) !== hash) {
            throw new Error('Saklanan eski sürüm eksik veya bozulmuş; dosyaya dokunulmadı.');
        }
        return bytes;
    }

    protected async manifest(root: URI, id: string | undefined): Promise<Manifest | undefined> {
        if (!isSnapshotId(id)) {
            return undefined;
        }
        const uri = root.resolve(`.patchway/snapshots/${id}.json`);
        const key = uri.toString();
        if (!this.manifests.has(key)) {
            const bytes = await this.read(uri);
            const manifest = bytes && parseManifest(new TextDecoder().decode(bytes));
            if (!manifest) {
                return undefined;
            }
            this.manifests.set(key, manifest);
        }
        return this.manifests.get(key);
    }

    /** Okunamayan karar dosyasının üzerine yazılmaması için hata yukarı iletilir. */
    protected async decisions(root: URI): Promise<Decisions> {
        const bytes = await this.read(root.resolve('.patchway/decisions.json'));
        return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : {};
    }

    protected decide(root: URI, task: Task, change: Change, update: (previous: Entry | undefined) => Entry): Promise<void> {
        const save = this.saving.catch(() => undefined).then(async () => {
            const decisions = await this.decisions(root);
            const entries = decisions[task.before!];
            decisions[task.before!] = { ...entries, [change.path]: update(entries?.[change.path]) };
            await this.files.write(root.resolve('.patchway/decisions.json'), JSON.stringify(decisions, undefined, 2) + '\n');
        });
        this.saving = save;
        return save;
    }
}
