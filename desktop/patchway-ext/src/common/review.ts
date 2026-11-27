/** Bir anlık görüntü: proje köküne göre yol -> içeriğin SHA-256 özeti. */
export interface Manifest {
    files: Record<string, string>;
    /** Kopyalanmayan (çok büyük veya okunamayan) dosyalar. */
    skipped: string[];
}
export interface Change {
    path: string;
    kind: 'added' | 'modified' | 'deleted';
    before?: string;
    after?: string;
}
export type Decision = 'kept' | 'reverted';
/**
 * Geri alma öncesi durum. `safe` ve `already` dışındakilerde kullanıcıya sorulur;
 * aksi halde kullanıcının kendi değişikliği sessizce silinebilir.
 */
export type RevertCheck = 'safe' | 'already' | 'changed-later' | 'changed-during' | 'uncertain';

export const isHash = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
export const isSnapshotId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]+$/.test(value);

/** Görüntü kayıtları diskten gelir; proje dışına veya Git ve Patchway klasörlerine yazdırılamaz. */
export function isSafePath(path: string): boolean {
    if (!path || path.includes('\\') || path.includes(':') || path.startsWith('/')) {
        return false;
    }
    return path.split('/').every(part => part !== '' && part !== '.' && part !== '..'
        && !['.git', '.patchway'].includes(part.toLowerCase()));
}

export function parseManifest(text: string): Manifest | undefined {
    try {
        const { files, skipped } = JSON.parse(text);
        if (typeof files !== 'object' || !files || Array.isArray(files) || !Array.isArray(skipped)) {
            return undefined;
        }
        const result: Manifest = { files: {}, skipped: skipped.filter(path => typeof path === 'string') };
        for (const [path, hash] of Object.entries(files)) {
            if (isSafePath(path) && isHash(hash)) {
                result.files[path] = hash;
            } else {
                result.skipped.push(path);
            }
        }
        return result;
    } catch {
        return undefined;
    }
}

export function changesBetween(before: Manifest, after: Manifest): Change[] {
    const skipped = new Set([...before.skipped, ...after.skipped]);
    const paths = new Set([...Object.keys(before.files), ...Object.keys(after.files)]);
    return [...paths].sort()
        .filter(path => !skipped.has(path) && before.files[path] !== after.files[path])
        .map(path => {
            const old = before.files[path];
            const now = after.files[path];
            return { path, kind: !old ? 'added' : !now ? 'deleted' : 'modified', before: old, after: now };
        });
}

/**
 * @param current dosyanın şu anki özeti; dosya yoksa `undefined`
 * @param context `agentHash`: ajanın dosyaya son yazdığı an; `uncertain`: bitiş görüntüsü sonradan alındı;
 * `expected`: bazı bölümler geri alındıysa dosyada beklenen içerik
 */
export function checkRevert(change: Change, current: string | undefined,
    context: { agentHash?: string; uncertain?: boolean; expected?: string }): RevertCheck {
    if (current === change.before) {
        return 'already';
    }
    if (current !== (context.expected ?? change.after)) {
        return 'changed-later';
    }
    if (context.uncertain) {
        return 'uncertain';
    }
    return context.agentHash && context.agentHash !== change.after ? 'changed-during' : 'safe';
}

/** Bütün dosyalar karara bağlandıysa görevin sonucu. */
export function statusOf(decisions: (Decision | undefined)[]): 'kept' | 'undone' | undefined {
    if (!decisions.length || decisions.includes(undefined)) {
        return undefined;
    }
    return decisions.includes('kept') ? 'kept' : 'undone';
}
