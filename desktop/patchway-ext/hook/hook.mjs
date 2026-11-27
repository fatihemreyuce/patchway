// Patchway: Claude Code olaylarını events.jsonl dosyasına ekler ve görev başında/sonunda
// proje dosyalarının anlık görüntüsünü alır. Hiçbir şey yazdırmaz, ajanı engellemez.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
    appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const store = dirname(fileURLToPath(import.meta.url));
const root = dirname(store);
const MAX_FILE = 5 * 1024 * 1024;
/** Claude Code'un hook zaman aşımından (30 sn) önce vazgeçilir. */
const BUDGET = 25000;
const SKIP_FOLDERS = ['.git', '.patchway', 'node_modules'];
const WALK_SKIP = [...SKIP_FOLDERS, 'dist', 'build', 'out', 'coverage', '.next'];

const included = path => {
    const parts = path.split('/');
    return !parts.some(part => SKIP_FOLDERS.includes(part)) && !parts.at(-1).startsWith('.env')
        && path !== '.claude/settings.local.json';
};
const hashOf = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = (path, fallback) => {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        return fallback;
    }
};
/** Yarım kalan yazma okunabilir dosya bırakmasın diye önce geçici dosyaya yazılır. */
const writeWhole = (path, data) => {
    const temporary = `${path}.${process.pid}.tmp`;
    writeFileSync(temporary, data);
    renameSync(temporary, path);
};

function walk(folder, prefix, found) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            if (!WALK_SKIP.includes(entry.name)) {
                walk(join(folder, entry.name), `${prefix}${entry.name}/`, found);
            }
        } else if (entry.isFile()) {
            found.push(prefix + entry.name);
        }
    }
    return found;
}

/** Git deposunda .gitignore kurallarına uyulur; Git geçmişine dokunulmaz. */
function listFiles() {
    const git = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
        { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 10000, windowsHide: true });
    const files = git.status === 0 ? [...new Set(git.stdout.split('\0').filter(Boolean))] : walk(root, '', []);
    return files.filter(included);
}

function takeSnapshot() {
    const deadline = Date.now() + BUDGET;
    const blobs = join(store, 'blobs');
    mkdirSync(blobs, { recursive: true });
    mkdirSync(join(store, 'snapshots'), { recursive: true });
    const cachePath = join(store, 'cache.json');
    const cache = readJson(cachePath, {});
    const seen = {};
    const files = {};
    const skipped = [];
    for (const path of listFiles()) {
        if (Date.now() > deadline) {
            // Alınan kopyalar saklanır; sonraki deneme daha hızlı olur.
            writeWhole(cachePath, JSON.stringify({ ...cache, ...seen }));
            return undefined;
        }
        try {
            const full = join(root, path);
            const stat = lstatSync(full);
            if (!stat.isFile()) {
                continue;
            }
            if (stat.size > MAX_FILE) {
                skipped.push(path);
                continue;
            }
            const known = cache[path];
            let hash = known && known[0] === stat.size && known[1] === stat.mtimeMs ? known[2] : undefined;
            if (!hash || !existsSync(join(blobs, hash))) {
                const bytes = readFileSync(full);
                hash = hashOf(bytes);
                const blob = join(blobs, hash);
                if (!existsSync(blob)) {
                    writeWhole(blob, bytes);
                    chmodSync(blob, 0o444);
                }
            }
            files[path] = hash;
            seen[path] = [stat.size, stat.mtimeMs, hash];
        } catch (error) {
            // Silinmiş dosya listede kalabilir; okunamayan dosya atlanmış sayılır.
            if (error.code !== 'ENOENT') {
                skipped.push(path);
            }
        }
    }
    writeWhole(cachePath, JSON.stringify(seen));
    const id = `${Date.now()}-${randomBytes(4).toString('hex')}`;
    writeWhole(join(store, 'snapshots', `${id}.json`), JSON.stringify({ files, skipped }));
    return id;
}

const attempt = run => {
    try {
        return run();
    } catch {
        return undefined;
    }
};

const chunks = [];
process.stdin.on('data', chunk => chunks.push(chunk));
process.stdin.on('end', () => {
    attempt(() => {
        const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const { hook_event_name, session_id, prompt, tool_name, tool_input, last_assistant_message } = input;
        const cut = (value, length) => typeof value === 'string' ? value.slice(0, length) : undefined;
        // Olay kaydına dosya içerikleri ve komut çıktıları yazılmaz.
        const event = {
            at: new Date().toISOString(), hook_event_name, session_id, prompt, tool_name,
            tool_input: tool_input && {
                file_path: tool_input.file_path,
                command: cut(tool_input.command, 300),
                description: cut(tool_input.description, 200),
            },
            last_assistant_message,
        };
        if (hook_event_name === 'UserPromptSubmit' || hook_event_name === 'Stop') {
            event.snapshot = attempt(takeSnapshot) ?? null;
        } else if (tool_name === 'Edit' || tool_name === 'Write') {
            event.file_hash = attempt(() => hashOf(readFileSync(resolve(root, tool_input.file_path))));
        }
        appendFileSync(join(store, 'events.jsonl'), JSON.stringify(event) + '\n');
    });
});
