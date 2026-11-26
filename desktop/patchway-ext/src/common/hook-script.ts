/** Projeye `.patchway/hook.mjs` olarak yazılan betik. */
export const HOOK_SCRIPT = `// Patchway: Claude Code olaylarını events.jsonl dosyasına ekler. Hiçbir şey yazdırmaz.
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const chunks = [];
process.stdin.on('data', chunk => chunks.push(chunk));
process.stdin.on('end', () => {
    try {
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const { hook_event_name, session_id, prompt, tool_name, tool_input, last_assistant_message } = input;
        const cut = (value, length) => typeof value === 'string' ? value.slice(0, length) : undefined;
        // Dosya içerikleri ve komut çıktıları kaydedilmez.
        const event = {
            at: new Date().toISOString(), hook_event_name, session_id, prompt, tool_name,
            tool_input: tool_input && {
                file_path: tool_input.file_path,
                command: cut(tool_input.command, 300),
                description: cut(tool_input.description, 200),
            },
            last_assistant_message,
        };
        appendFileSync(join(dirname(fileURLToPath(import.meta.url)), 'events.jsonl'), JSON.stringify(event) + '\\n');
    } catch {
        // Ajanın işini hiçbir koşulda engelleme.
    }
});
`;
