import { parseUsage, Usage } from './usage.js';
/** Sınırı kullanıcının verdiği görevlerin oturum kimliği; hook betiğindekiyle aynıdır. */
export const MANUAL_SESSION = 'patchway-manual';

export type TaskStatus = 'running' | 'review' | 'interrupted';
export interface Step {
    verb: 'mention' | 'read' | 'edit' | 'run';
    /** Dosya yolu; komutlarda açıklama veya komutun kendisi. */
    target: string;
    /** Komutlarda çalıştırılan komut. */
    detail?: string;
}
export interface Task {
    id: string;
    sessionId: string;
    title: string;
    startedAt: string;
    status: TaskStatus;
    steps: Step[];
    reply?: string;
    /** Görevde harcanan token; yalnızca Claude Code görevlerinde. */
    usage?: Usage;
    /** Ajanın durduğu an; yarıda kalan görevde sıradaki görevin başlangıcı. */
    endedAt?: string;
    /** Sıradaki görevin başlangıcı. */
    next?: string;
    /** Görev başındaki ve sonundaki anlık görüntülerin kimlikleri. */
    before?: string;
    after?: string;
    /** Bitiş görüntüsü yok; sonraki görevin başlangıcı kullanılıyor. */
    uncertain?: boolean;
    /** Ajanın yazdığı dosyalar: mutlak yol -> son yazdığı andaki içerik özeti. */
    written: Record<string, string>;
}

const FILE_VERBS: Record<string, Step['verb']> = { Read: 'read', Edit: 'edit', Write: 'edit' };
const SHELLS = ['Bash', 'PowerShell'];
const MENTION = /(?:^|\s)@(?:"([^"]+)"|([^\s"@]+))/g;

/** `@dosya` ile bağlama eklenen dosyalar araç olayı üretmez; görev metninden okunur. */
function mentions(text: string): string[] {
    const found = [...text.matchAll(MENTION)]
        // Türkçe ekleri ("@a.js'i") ve cümle noktalamasını ayır.
        .map(match => match[1] ?? match[2].split(/['’]/)[0].replace(/[.,;:!?)\]}]+$/, ''))
        .filter(path => /\.[a-z0-9]{1,8}$/i.test(path));
    return [...new Set(found)];
}

function stepOf(tool: string, input: any): Step | undefined {
    if (SHELLS.includes(tool) && typeof input?.command === 'string') {
        return { verb: 'run', target: input.description || input.command, detail: input.command };
    }
    const verb = FILE_VERBS[tool];
    return verb && typeof input?.file_path === 'string' ? { verb, target: input.file_path } : undefined;
}

function parse(line: string): any {
    try {
        const value = JSON.parse(line);
        return value && typeof value === 'object' ? value : undefined;
    } catch {
        return undefined;
    }
}

/** `.patchway/events.jsonl` içeriğinden görev listesini çıkarır; en yeni görev başta. */
export function tasksFromLog(log: string): Task[] {
    const tasks: Task[] = [];
    const open = new Map<string, Task>();
    const text = (value: unknown) => typeof value === 'string' ? value : undefined;
    for (const line of log.split('\n')) {
        const event = parse(line.trim());
        if (!event || typeof event.session_id !== 'string') {
            continue;
        }
        const current = open.get(event.session_id);
        if (event.hook_event_name === 'UserPromptSubmit') {
            const title = typeof event.prompt === 'string' ? event.prompt.trim() : '';
            if (!title) {
                continue;
            }
            // Durma olayı gelmeden yeni görev geldiyse öncekisi yarıda kalmıştır.
            if (current) {
                current.status = 'interrupted';
                current.endedAt = String(event.at ?? '');
                if (text(event.snapshot)) {
                    current.after = event.snapshot;
                    current.uncertain = true;
                }
            }
            const task: Task = {
                id: `${event.session_id}:${tasks.length}`, sessionId: event.session_id,
                title, startedAt: String(event.at ?? ''), status: 'running',
                steps: mentions(title).map(target => ({ verb: 'mention', target })),
                before: text(event.snapshot), written: {},
            };
            // Hangi oturumdan gelirse gelsin yeni görev, öncekinin test penceresini kapatır.
            const previous = tasks.at(-1);
            if (previous) {
                previous.next = task.startedAt;
            }
            tasks.push(task);
            open.set(event.session_id, task);
        } else if (current && event.hook_event_name === 'PostToolUse') {
            if (text(event.file_hash) && text(event.tool_input?.file_path)) {
                current.written[event.tool_input.file_path] = event.file_hash;
            }
            const step = stepOf(event.tool_name, event.tool_input);
            if (step && !current.steps.some(s => s.verb === step.verb && s.target === step.target && s.detail === step.detail)) {
                current.steps.push(step);
            }
        } else if (current && event.hook_event_name === 'Stop') {
            current.status = 'review';
            current.endedAt = String(event.at ?? '');
            current.after = text(event.snapshot);
            current.usage = parseUsage(event.usage);
            if (typeof event.last_assistant_message === 'string') {
                current.reply = event.last_assistant_message;
            }
            open.delete(event.session_id);
        }
    }
    return tasks.reverse();
}
