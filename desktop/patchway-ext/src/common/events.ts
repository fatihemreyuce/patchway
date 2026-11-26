export type TaskStatus = 'running' | 'review' | 'interrupted';
export interface Step { verb: 'read' | 'edit'; file: string }
export interface Task {
    id: string;
    sessionId: string;
    title: string;
    startedAt: string;
    status: TaskStatus;
    steps: Step[];
    reply?: string;
}

const VERBS: Record<string, Step['verb']> = { Read: 'read', Edit: 'edit', Write: 'edit' };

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
            }
            const task: Task = {
                id: `${event.session_id}:${tasks.length}`, sessionId: event.session_id,
                title, startedAt: String(event.at ?? ''), status: 'running', steps: [],
            };
            tasks.push(task);
            open.set(event.session_id, task);
        } else if (current && event.hook_event_name === 'PostToolUse') {
            const verb = VERBS[event.tool_name];
            const file = event.tool_input?.file_path;
            if (verb && typeof file === 'string' && !current.steps.some(s => s.verb === verb && s.file === file)) {
                current.steps.push({ verb, file });
            }
        } else if (current && event.hook_event_name === 'Stop') {
            current.status = 'review';
            if (typeof event.last_assistant_message === 'string') {
                current.reply = event.last_assistant_message;
            }
            open.delete(event.session_id);
        }
    }
    return tasks.reverse();
}
