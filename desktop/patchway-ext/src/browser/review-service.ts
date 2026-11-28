import { open, OpenerService, Saveable } from '@theia/core/lib/browser';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { BinaryBuffer } from '@theia/core/lib/common/buffer';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { createTwoFilesPatch } from 'diff';
import { Task } from '../common/events.js';
import { parseRewind, Preview, preview, Rewind, REWIND_FILE, RewindItem, rewindPlan, undoAction } from '../common/rewind.js';
import { SummaryFile } from '../common/summary.js';
import {
    Change, changesBetween, checkRevert, Decision, isSnapshotId, Manifest, parseManifest, RevertCheck, statusOf,
} from '../common/review.js';
import { compose, decodeText, Hunk, hunksBetween, revertInChanged } from '../common/hunks.js';
import { tr } from '../common/i18n.js';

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
        const label = tr('{0} ({1} ↔ şimdi)', file.path.base, since === 'end' ? tr('görevin bitişi') : tr('görev öncesi'));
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
            ? tr('{0}: ikili veya çok büyük dosya, içeriği verilmedi.', change.path)
            : createTwoFilesPatch(change.path, change.path, before, after);
    }

    /** Dosyanın şu anki metni; yoksa veya metin değilse tanımsız. */
    async currentText(root: URI, path: string): Promise<string | undefined> {
        const bytes = await this.read(root.resolve(path));
        return bytes && decodeText(bytes);
    }

    /** Özet için dosyanın görev öncesi ve sonrası metni. */
    async contents(root: URI, change: Change): Promise<SummaryFile> {
        const content = async (hash: string | undefined) => hash ? decodeText(await this.verified(root, hash)) : undefined;
        return { path: change.path, kind: change.kind, before: await content(change.before), after: await content(change.after) };
    }

    /** Görevin başına dönmek için dosyalara ne yapılacağı. @param tasks yeniden eskiye görev listesi */
    async planRewind(root: URI, tasks: Task[], reviews: Record<string, Review>, target: Task): Promise<{ items: RewindItem[]; tasks: Task[] }> {
        if (tasks[0]?.status === 'running') {
            throw new Error(tr('Süren görev varken dönülemez; önce görevi bitir.'));
        }
        const range = tasks.slice(0, tasks.findIndex(task => task.id === target.id) + 1).reverse().filter(task => reviews[task.id]);
        const start = await this.manifest(root, target.before);
        if (!start || range[0]?.id !== target.id) {
            throw new Error(tr('Bu görevin başındaki görüntü artık saklanmıyor.'));
        }
        const changes = range.map(task => reviews[task.id].files.filter(file => !start.skipped.includes(file.path)));
        const current: Record<string, string | undefined> = {};
        for (const path of new Set(changes.flat().map(file => file.path))) {
            current[path] = await this.currentHash(root.resolve(path));
        }
        return { items: rewindPlan(start.files, changes, current), tasks: range };
    }

    /** Her dosyada kaç satırın değişeceği; metin olarak okunamayan dosyada tanımsız. */
    async previews(root: URI, items: RewindItem[]): Promise<Record<string, Preview>> {
        const result: Record<string, Preview> = {};
        for (const item of items) {
            try {
                const current = item.current ? decodeText((await this.read(root.resolve(item.path)))!) : '';
                const target = item.target ? decodeText(await this.verified(root, item.target)) : '';
                if (current !== undefined && target !== undefined) {
                    result[item.path] = preview(current, target);
                }
            } catch (error) {
                console.error('Dönüş önizlemesi hazırlanamadı', item.path, error);
            }
        }
        return result;
    }

    /** Seçilen dosyaları döndürür; önce hepsi doğrulanır, her birinin şu anki hâli yedeklenir. */
    async rewind(root: URI, items: RewindItem[], tasks: Task[], reviews: Record<string, Review>, title: string): Promise<void> {
        const contents = new Map<string, Uint8Array>();
        for (const item of items) {
            const file = root.resolve(item.path);
            this.assertSaved(file);
            if (await this.currentHash(file) !== item.current) {
                throw new Error(tr('{0} bu sırada değişti; hiçbir dosyaya dokunulmadı. Yeniden dene.', item.path));
            }
            if (item.target) {
                contents.set(item.path, await this.verified(root, item.target));
            }
            if (item.current) {
                await this.store(root, item.current, (await this.read(file))!);
            }
        }
        const before = await this.decisions(root);
        const touched = new Set(items.map(item => item.path));
        const record: Rewind = {
            at: new Date().toISOString(), title,
            items: items.map(item => ({ path: item.path, previous: item.current, next: item.target })),
            decisions: Object.fromEntries(tasks.map(task => [task.before!, Object.fromEntries(reviews[task.id].files
                .filter(file => touched.has(file.path)).map(file => [file.path, before[task.before!]?.[file.path] ?? null]))])),
        };
        // Kayıt dosyalardan önce yazılır: yarıda kalırsa da geri alınabilir.
        await this.files.write(root.resolve(REWIND_FILE), JSON.stringify(record, undefined, 2) + '\n');
        for (const item of items) {
            const file = root.resolve(item.path);
            const content = contents.get(item.path);
            if (content) {
                await this.files.writeFile(file, BinaryBuffer.wrap(content));
            } else {
                await this.files.delete(file, { useTrash: true });
            }
        }
        for (const task of tasks) {
            for (const change of reviews[task.id].files.filter(file => touched.has(file.path))) {
                await this.decide(root, task, change, previous => ({ ...previous, hunks: {}, decision: 'reverted', revertedAt: record.at }));
            }
        }
    }

    async lastRewind(root: URI): Promise<Rewind | undefined> {
        const bytes = await this.read(root.resolve(REWIND_FILE));
        return bytes && parseRewind(new TextDecoder().decode(bytes));
    }

    /** Son dönüşü geri alır. @returns sonradan değiştiği için dokunulmayan dosyalar */
    async undoRewind(root: URI): Promise<string[]> {
        const record = await this.lastRewind(root);
        if (!record) {
            return [];
        }
        const skipped: string[] = [];
        for (const item of record.items) {
            const file = root.resolve(item.path);
            this.assertSaved(file);
            const action = undoAction(item, await this.currentHash(file));
            if (action === 'write') {
                await this.files.writeFile(file, BinaryBuffer.wrap(await this.verified(root, item.previous!)));
            } else if (action === 'delete') {
                await this.files.delete(file, { useTrash: true });
            } else if (action === 'changed') {
                skipped.push(item.path);
            }
        }
        const save = this.saving.catch(() => undefined).then(async () => {
            const decisions = await this.decisions(root);
            for (const [task, entries] of Object.entries(record.decisions)) {
                for (const [path, entry] of Object.entries(entries)) {
                    if (skipped.includes(path)) {
                        continue;
                    }
                    decisions[task] = { ...decisions[task] };
                    if (entry) {
                        decisions[task][path] = entry as Entry;
                    } else {
                        delete decisions[task][path];
                    }
                }
            }
            await this.files.write(root.resolve('.patchway/decisions.json'), JSON.stringify(decisions, undefined, 2) + '\n');
        });
        this.saving = save;
        await save;
        await this.files.delete(root.resolve(REWIND_FILE));
        return skipped;
    }

    protected async currentHash(file: URI): Promise<string | undefined> {
        const bytes = await this.read(file);
        return bytes && hashOf(bytes);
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
            throw new Error(tr('Bu dosyada bölüm bazında geri alma yapılamıyor. Farkı açıp kontrol et.'));
        }
        const reverted = revertedIn(change.hunks);
        const untouched = text === compose(texts.after, texts.hunks, reverted);
        const next = untouched
            ? compose(texts.after, texts.hunks, new Set([...reverted, index]))
            : revertInChanged(text, texts.after, texts.hunks[index]);
        if (next === undefined) {
            throw new Error(tr('Bu bölümün satırları görevden sonra değişmiş; otomatik geri alınamıyor. Farkı açıp elle düzelt.'));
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
                throw new Error(tr('Dosya bu sırada yine değişti. Farkı kontrol edip yeniden dene.'));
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
                throw new Error(tr('Dosya bu sırada yine değişti. Farkı kontrol edip yeniden dene.'));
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
            throw new Error(tr('{0} editörde kaydedilmemiş. Önce kaydet veya sekmeyi kapat.', file.path.base));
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
            throw new Error(tr('Saklanan eski sürüm eksik veya bozulmuş; dosyaya dokunulmadı.'));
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
