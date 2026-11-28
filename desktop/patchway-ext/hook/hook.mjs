// Patchway: Claude Code olaylarını events.jsonl dosyasına ekler ve görev başında/sonunda
// proje dosyalarının anlık görüntüsünü alır. Yalnızca komut bekçisi açıkken ve bir kural
// eşleştiğinde ajanı durdurur; onun dışında hiçbir şey yazdırmaz.
// Hook'u olmayan ajanlar için görev sınırı uygulamadan elle de verilebilir.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
    appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync,
    writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// `--warm <proje>`: uygulama ilk kopyayı arka planda hazırlar ve eskileri temizler.
const warmIndex = process.argv.indexOf('--warm');
const warm = warmIndex >= 0;
// `--manual <proje> <start|stop> [başlık]`
const manualIndex = process.argv.indexOf('--manual');
const manual = manualIndex >= 0;
const given = warm ? process.argv[warmIndex + 1] : manual ? process.argv[manualIndex + 1] : undefined;
const store = given ? join(given, '.patchway') : dirname(fileURLToPath(import.meta.url));
const root = dirname(store);
const MAX_FILE = 5 * 1024 * 1024;
/** Hook'ta Claude Code'un zaman aşımından (30 sn) önce vazgeçilir; ön hazırlık bekletmez. */
const BUDGET = warm || manual ? 10 * 60 * 1000 : 25000;
/** Yaklaşık son 30 görevin görüntüsü saklanır. */
const KEEP_SNAPSHOTS = 60;
/** Yeni kopyalar ve geri alma yedekleri en az bu kadar durur. */
const KEEP_AGE = 7 * 24 * 60 * 60 * 1000;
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
    try {
        renameSync(temporary, path);
    } catch (error) {
        rmSync(temporary, { force: true });
        throw error;
    }
};
/** Aynı içeriği eşzamanlı çalışan başka bir süreç yazmış olabilir; bu hata değildir. */
const writeBlob = (path, bytes) => {
    if (existsSync(path)) {
        return;
    }
    try {
        writeWhole(path, bytes);
        chmodSync(path, 0o444);
    } catch (error) {
        if (!existsSync(path)) {
            throw error;
        }
    }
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

/** Görüntü alınırken temizlik yapılmasın diye işaret bırakır. */
function whileBusy(run) {
    const marker = join(store, `busy-${process.pid}`);
    writeFileSync(marker, '');
    try {
        return run();
    } finally {
        rmSync(marker, { force: true });
    }
}

/** Emin olunamayan her durumda (okunamayan kayıt, süren görüntü) hiçbir şey silinmez. */
function cleanUp() {
    const busy = () => readdirSync(store).some(name =>
        name.startsWith('busy-') && Date.now() - statSync(join(store, name)).mtimeMs < 5 * 60 * 1000);
    const snapshots = join(store, 'snapshots');
    const blobs = join(store, 'blobs');
    if (busy() || !existsSync(blobs)) {
        return;
    }
    const names = existsSync(snapshots) ? readdirSync(snapshots).filter(name => name.endsWith('.json')).sort() : [];
    const used = new Set();
    for (const name of names.slice(-KEEP_SNAPSHOTS)) {
        Object.values(JSON.parse(readFileSync(join(snapshots, name), 'utf8')).files).forEach(hash => used.add(hash));
    }
    const decisions = join(store, 'decisions.json');
    if (existsSync(decisions)) {
        for (const task of Object.values(JSON.parse(readFileSync(decisions, 'utf8')))) {
            Object.values(task).forEach(entry => entry.backup && used.add(entry.backup));
        }
    }
    const old = names.slice(0, -KEEP_SNAPSHOTS);
    const unused = readdirSync(blobs).filter(name =>
        !used.has(name) && Date.now() - statSync(join(blobs, name)).mtimeMs > KEEP_AGE);
    if (busy()) {
        return;
    }
    old.forEach(name => rmSync(join(snapshots, name), { force: true }));
    unused.forEach(name => rmSync(join(blobs, name), { force: true }));
}

function takeSnapshot(record = true) {
    const deadline = Date.now() + BUDGET;
    const blobs = join(store, 'blobs');
    mkdirSync(blobs, { recursive: true });
    mkdirSync(join(store, 'snapshots'), { recursive: true });
    const cachePath = join(store, 'cache.json');
    const cache = readJson(cachePath, {});
    const seen = {};
    const files = {};
    const skipped = [];
    // Önbellek yalnızca hız içindir; yazılamaması görüntüyü bozmaz.
    const saveCache = entries => attempt(() => writeWhole(cachePath, JSON.stringify(entries)));
    let count = 0;
    for (const path of listFiles()) {
        if (Date.now() > deadline) {
            // Alınan kopyalar saklanır; sonraki deneme daha hızlı olur.
            saveCache({ ...cache, ...seen });
            return undefined;
        }
        if (++count % 500 === 0) {
            saveCache({ ...cache, ...seen });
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
                writeBlob(join(blobs, hash), bytes);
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
    saveCache(seen);
    if (!record) {
        return undefined;
    }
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

/**
 * Görevde harcanan token: oturum kaydından yalnızca sayılar toplanır. Aynı yanıt birden çok satıra
 * yazılabilir; her ileti kimliği bir kez, son haliyle sayılır.
 */
function usageSince(transcript, session) {
    const asked = readFileSync(join(store, 'events.jsonl'), 'utf8').split('\n').reverse()
        .map(line => attempt(() => JSON.parse(line)))
        .find(event => event?.session_id === session && event.hook_event_name === 'UserPromptSubmit');
    // İki kaydın saati arasında küçük oynama olabilir.
    const start = Date.parse(asked.at) - 1000;
    const replies = new Map();
    for (const line of readFileSync(transcript, 'utf8').split('\n')) {
        const entry = line.includes('"usage"') ? attempt(() => JSON.parse(line)) : undefined;
        if (entry?.type === 'assistant' && entry.message?.usage && Date.parse(entry.timestamp) >= start) {
            replies.set(entry.message.id ?? entry.uuid, entry.message.usage);
        }
    }
    if (!replies.size) {
        return undefined;
    }
    const sum = name => [...replies.values()].reduce((total, usage) => total + (Number(usage[name]) || 0), 0);
    return { input: sum('input_tokens') + sum('cache_creation_input_tokens'), output: sum('output_tokens'), cache: sum('cache_read_input_tokens') };
}

/** Olayı kaydeder; görev başında ve sonunda görüntü alır. */
function record(input) {
    const { hook_event_name, session_id, prompt, tool_name, tool_input, last_assistant_message, message, notification_type } = input;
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
        message: cut(message, 300), notification_type,
    };
    if (hook_event_name === 'UserPromptSubmit' || hook_event_name === 'Stop') {
        event.snapshot = attempt(() => whileBusy(takeSnapshot)) ?? null;
    } else if (tool_name === 'Edit' || tool_name === 'Write') {
        event.file_hash = attempt(() => hashOf(readFileSync(resolve(root, tool_input.file_path))));
    }
    if (hook_event_name === 'Stop' && input.transcript_path) {
        event.usage = attempt(() => usageSince(input.transcript_path, session_id));
    }
    // Elle verilen sınırda görüntü alınamadıysa görev yarım kaydedilmez; kullanıcıya hata döner.
    if (manual && !event.snapshot) {
        throw new Error('Proje dosyalarının kopyası alınamadı.');
    }
    appendFileSync(join(store, 'events.jsonl'), JSON.stringify(event) + '\n');
}

// ---- Komut bekçisi ----

/** Uygulamanın açık olduğunu bildiren dosya bundan eskiyse karar Claude Code'a bırakılır. */
const ALIVE = 90 * 1000;
/** Testte kısaltılabilir. */
const ANSWER = Number(process.env.PATCHWAY_GUARD_WAIT) || 10 * 60 * 1000;
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const within = (folder, path) => {
    const rest = relative(folder, path);
    return !rest.startsWith('..') && !isAbsolute(rest);
};

/** Eşleşen ilk açık kural; `block` olan `ask` olandan önce gelir. */
function matchedRule(config, input) {
    const command = typeof input.tool_input?.command === 'string' ? input.tool_input.command : undefined;
    const file = typeof input.tool_input?.file_path === 'string' ? resolve(root, input.tool_input.file_path) : undefined;
    const matches = rule => {
        if (rule.pattern) {
            return command !== undefined && new RegExp(rule.pattern, 'i').test(command);
        }
        if (rule.text) {
            return command !== undefined && command.toLowerCase().includes(rule.text.toLowerCase());
        }
        if (rule.id === 'outside') {
            // Claude Code'un kendi notları ve geçici dosyaları proje dışıdır ama olağandır.
            return file !== undefined && ![root, join(homedir(), '.claude'), tmpdir()].some(folder => within(folder, file));
        }
        if (rule.id === 'patchway') {
            // Bekçinin kendi ayarı ve bağlantı dosyaları.
            const own = /(^|[\\/])(\.patchway[\\/](hook\.mjs|guard)|\.claude[\\/]settings)/i;
            return own.test(command ?? '') || (file !== undefined && own.test(file));
        }
        return false;
    };
    const found = [...config.rules, ...config.custom].filter(rule => rule.mode !== 'off' && matches(rule));
    return found.find(rule => rule.mode === 'block') ?? found[0];
}

const answer = (permissionDecision, permissionDecisionReason) => process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
}));

function guard(input) {
    const config = readJson(join(store, 'guard.json'), undefined);
    if (!config?.enabled) {
        return;
    }
    const rule = matchedRule(config, input);
    if (!rule) {
        return;
    }
    const folder = join(store, 'guard');
    const command = String(input.tool_input?.command ?? input.tool_input?.file_path ?? '').slice(0, 2000);
    const finish = (decision, outcome, note) => {
        mkdirSync(folder, { recursive: true });
        appendFileSync(join(folder, 'log.jsonl'),
            JSON.stringify({ at: new Date().toISOString(), command, rule: rule.id, outcome, note }) + '\n');
        answer(decision, note);
    };
    if (rule.mode === 'block') {
        return finish('deny', 'rule', config.messages.blocked);
    }
    const alive = attempt(() => Date.now() - statSync(join(folder, 'alive')).mtimeMs);
    if (alive === undefined || alive > ALIVE) {
        return finish('ask', 'passed', config.messages.closed);
    }
    const id = `${Date.now()}-${randomBytes(4).toString('hex')}`;
    const request = join(folder, 'requests', `${id}.json`);
    const reply = join(folder, 'answers', `${id}.json`);
    mkdirSync(dirname(request), { recursive: true });
    writeWhole(request, JSON.stringify({
        id, at: new Date().toISOString(), tool: input.tool_name, command, rule: rule.id, until: Date.now() + ANSWER,
    }));
    try {
        const deadline = Date.now() + ANSWER;
        while (Date.now() < deadline) {
            const decided = readJson(reply, undefined);
            if (decided) {
                rmSync(reply, { force: true });
                return decided.decision === 'allow'
                    ? finish('allow', 'allowed', config.messages.allowed)
                    : finish('deny', 'blocked', String(decided.note || config.messages.blocked).slice(0, 500));
            }
            pause(250);
        }
        finish('deny', 'timeout', config.messages.timeout);
    } finally {
        rmSync(request, { force: true });
    }
}

function handleEvent() {
    const chunks = [];
    process.stdin.on('data', chunk => chunks.push(chunk));
    process.stdin.on('end', () => {
        attempt(() => {
            const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (input.hook_event_name === 'PreToolUse') {
                guard(input);
            } else {
                record(input);
            }
        });
    });
}

function handleManual() {
    const [action, title] = process.argv.slice(manualIndex + 2);
    const name = { start: 'UserPromptSubmit', stop: 'Stop' }[action];
    if (!name || !existsSync(root)) {
        throw new Error('Geçersiz istek.');
    }
    mkdirSync(store, { recursive: true });
    const ignore = join(store, '.gitignore');
    if (!existsSync(ignore)) {
        writeFileSync(ignore, '*\n');
    }
    record({ hook_event_name: name, session_id: 'patchway-manual', prompt: title || 'Elle görev' });
}

if (manual) {
    handleManual();
} else if (!warm) {
    handleEvent();
} else if (existsSync(store)) {
    attempt(() => whileBusy(() => takeSnapshot(false)));
    attempt(cleanUp);
}
