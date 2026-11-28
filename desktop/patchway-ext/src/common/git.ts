export type GitState = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'conflict';

export interface GitFile {
    /** Depo köküne göre yol. */
    path: string;
    /** Yeniden adlandırmada eski yol. */
    from?: string;
    state: GitState;
    /** Eklenen ve silinen satır sayısı; ikili dosyada yoktur. */
    added?: number;
    removed?: number;
}

export interface GitCommit {
    hash: string;
    subject: string;
    author: string;
    /** Milisaniye. */
    at: number;
}

export interface GitStatus {
    branch: string;
    /** Dalın uzak karşılığı var. */
    upstream: boolean;
    ahead: number;
    behind: number;
    files: GitFile[];
    /** `origin` adresi; bağlı değilse yoktur. */
    remote?: string;
}

const CONFLICTS = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'];

function stateOf(code: string): GitState {
    if (CONFLICTS.includes(code)) {
        return 'conflict';
    }
    if (code === '??') {
        return 'untracked';
    }
    if (code.includes('R') || code.includes('C')) {
        return 'renamed';
    }
    if (code.includes('D')) {
        return 'deleted';
    }
    return code.includes('A') ? 'added' : 'modified';
}

/** `git status --porcelain=v1 -z -b` çıktısını okur. */
export function parseStatus(output: string): GitStatus {
    const parts = output.split('\0').filter(Boolean);
    const header = parts[0]?.startsWith('## ') ? parts.shift()!.slice(3) : '';
    const name = header.replace(/^No commits yet on /, '').split('...')[0];
    const files: GitFile[] = [];
    for (let i = 0; i < parts.length; i++) {
        const state = stateOf(parts[i].slice(0, 2));
        const path = parts[i].slice(3);
        // Yeniden adlandırmada eski yol ayrı bir parça olarak gelir.
        files.push(state === 'renamed' ? { path, from: parts[++i], state } : { path, state });
    }
    return {
        branch: name.startsWith('HEAD') ? 'HEAD' : name,
        upstream: header.includes('...'),
        ahead: Number(/ahead (\d+)/.exec(header)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(header)?.[1] ?? 0),
        files,
    };
}

/** `git diff --numstat -z` çıktısını yola göre eşler. */
export function parseNumstat(output: string): Record<string, { added: number; removed: number }> {
    const parts = output.split('\0');
    const result: Record<string, { added: number; removed: number }> = {};
    for (let i = 0; i < parts.length; i++) {
        const match = /^(\d+|-)\t(\d+|-)\t(.*)$/s.exec(parts[i]);
        if (!match) {
            continue;
        }
        // Yeniden adlandırmada yol boş gelir; ardından eski ve yeni yol yazılır.
        const path = match[3] || parts[i += 2];
        if (match[1] !== '-') {
            result[path] = { added: Number(match[1]), removed: Number(match[2]) };
        }
    }
    return result;
}

/** Alanları 0x1f, kayıtları 0x1e ile ayrılmış `git log` çıktısı. */
export function parseLog(output: string): GitCommit[] {
    return output.split('\u001e').map(record => record.trim()).filter(Boolean).map(record => {
        const [hash, subject, author, seconds] = record.split('\u001f');
        return { hash, subject, author, at: Number(seconds) * 1000 };
    });
}

export interface AgentOrigin {
    /** Dosyaya dokunan görevin başlığı. */
    task: string;
    /** Değişiklik henüz tutulmadı. */
    pending: boolean;
}

/**
 * Dosyayı hangi ajan görevinin değiştirdiğini bulur.
 * @param path depo köküne göre yol
 * @param folder açık projenin depo köküne göre yolu
 * @param tasks en yeni görev başta
 */
export function agentOrigin(path: string, folder: string, tasks: { id: string; title: string }[],
    reviews: Record<string, { files: { path: string; decision?: string }[] }>): AgentOrigin | undefined {
    if (folder && !path.startsWith(`${folder}/`)) {
        return undefined;
    }
    const local = folder ? path.slice(folder.length + 1) : path;
    for (const task of tasks) {
        const file = reviews[task.id]?.files.find(candidate => candidate.path === local);
        if (file && file.decision !== 'reverted') {
            return { task: task.title.split('\n')[0].trim(), pending: !file.decision };
        }
    }
    return undefined;
}

/** Commit başlığının alışılmış en uzun hali. */
const SUBJECT = 72;

/** İlk görev başlık, diğerleri madde olur. */
export function suggestMessage(tasks: string[]): string {
    const [first, ...rest] = [...new Set(tasks)];
    if (!first) {
        return '';
    }
    const subject = first.length > SUBJECT ? `${first.slice(0, SUBJECT - 1)}…` : first;
    return rest.length ? `${subject}\n\n${rest.map(task => `- ${task}`).join('\n')}` : subject;
}

const SENSITIVE = /(^|\/)(\.env(\..*)?|id_rsa|id_ed25519|settings\.local\.json|[^/]*\.(pem|key|pfx|p12))$/i;

/** Gizli bilgi taşıyabilecek dosya; commit listesinde işaretsiz başlar. */
export const sensitive = (path: string): boolean => SENSITIVE.test(path);
