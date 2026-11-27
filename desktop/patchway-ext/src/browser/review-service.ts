import { open, OpenerService, Saveable } from '@theia/core/lib/browser';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { BinaryBuffer } from '@theia/core/lib/common/buffer';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable } from '@theia/core/shared/inversify';
import { EditorManager } from '@theia/editor/lib/browser';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { Task } from '../common/events.js';
import {
    Change, changesBetween, checkRevert, Decision, isSnapshotId, Manifest, parseManifest, RevertCheck, statusOf,
} from '../common/review.js';

export interface ReviewedFile extends Change { decision?: Decision }
export interface Review {
    files: ReviewedFile[];
    skipped: number;
    /** Bütün dosyalar karara bağlandıysa görevin sonucu. */
    result?: 'kept' | 'undone';
}
/** Riskli geri almada kullanıcının seçimi; `undefined` vazgeçmektir. */
export type AskRevert = (check: Exclude<RevertCheck, 'safe' | 'already'>) => Promise<'revert' | 'diff' | undefined>;

type Decisions = Record<string, Record<string, { decision: Decision; backup?: string }>>;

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
                const files = changesBetween(before, after).map(change => ({ ...change, decision: made[change.path]?.decision }));
                const skipped = new Set([...before.skipped, ...after.skipped]).size;
                result[task.id] = { files, skipped, result: statusOf(files.map(file => file.decision)) };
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

    keep(root: URI, task: Task, change: Change): Promise<void> {
        return this.decide(root, task, change, { decision: 'kept' });
    }

    /** Dosyayı görev öncesine döndürür. Yazmadan önce o anki hali yedeklenir. */
    async revert(root: URI, task: Task, review: Review, change: Change, ask: AskRevert): Promise<void> {
        const file = root.resolve(change.path);
        this.assertSaved(file);
        const current = await this.read(file);
        const currentHash = current && await hashOf(current);
        const full = normalize(file.path.fsPath());
        const agentHash = Object.entries(task.written)
            .find(([path]) => [full, normalize(change.path)].includes(normalize(path)))?.[1];
        // .gitignore değiştiyse "eklenen" dosya aslında önceden var olabilir.
        const uncertain = task.uncertain
            || (change.kind === 'added' && review.files.some(other => other.path.endsWith('.gitignore')));
        const check = checkRevert(change, currentHash, { agentHash, uncertain });

        if (check !== 'safe' && check !== 'already') {
            const choice = await ask(check);
            if (choice === 'diff') {
                return this.showDiff(root, change, check === 'changed-later' ? 'end' : 'task');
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
        await this.decide(root, task, change, { decision: 'reverted', backup: currentHash });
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

    protected decide(root: URI, task: Task, change: Change, entry: Decisions[string][string]): Promise<void> {
        const save = this.saving.catch(() => undefined).then(async () => {
            const decisions = await this.decisions(root);
            decisions[task.before!] = { ...decisions[task.before!], [change.path]: entry };
            await this.files.write(root.resolve('.patchway/decisions.json'), JSON.stringify(decisions, undefined, 2) + '\n');
        });
        this.saving = save;
        return save;
    }
}
