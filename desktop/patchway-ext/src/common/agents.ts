import { Platform, PLATFORM } from './platform.js';
/** Ajanlar kendi komutlarıyla ve kendi girişleriyle çalışır; Patchway yalnızca terminal açar. */
export interface Agent {
    id: string;
    name: string;
    /** Öncelik sırasıyla denenen komut adları. */
    commands: string[];
    /** Genel adlı bir komut ancak yolu bunu içeriyorsa bu ajana aittir. */
    pathHint?: Record<string, string>;
    /** Kurulum komutu. Terminale yalnızca yazılır; çalıştırmak kullanıcıya kalır. */
    install?: string;
    /** Logosu yok; adının baş harfi gösterilir. */
    monogram?: boolean;
}

const npm = (name: string) => `npm install -g ${name}`;

export const AGENTS: Agent[] = [
    { id: 'claude', name: 'Claude Code', commands: ['claude'], install: npm('@anthropic-ai/claude-code') },
    { id: 'codex', name: 'Codex', commands: ['codex'], install: npm('@openai/codex') },
    { id: 'agy', name: 'Antigravity', commands: ['agy'] },
    { id: 'kimi', name: 'Kimi Code', commands: ['kimi'], install: npm('@moonshot-ai/kimi-code') },
    { id: 'grok', name: 'Grok Build', commands: ['grok'], install: 'irm https://x.ai/cli/install.ps1 | iex' },
    { id: 'opencode', name: 'OpenCode', commands: ['opencode'], install: npm('opencode-ai') },
    { id: 'hermes', name: 'Hermes Agent', commands: ['hermes'], install: 'iex (irm https://hermes-agent.nousresearch.com/install.ps1)' },
    { id: 'gemini', name: 'Gemini CLI', commands: ['gemini'], install: npm('@google/gemini-cli') },
    { id: 'cursor', name: 'Cursor CLI', commands: ['cursor-agent', 'agent'], pathHint: { agent: 'cursor' }, install: "irm 'https://cursor.com/install?win32=true' | iex" },
    { id: 'copilot', name: 'GitHub Copilot', commands: ['copilot'], install: npm('@github/copilot') },
    { id: 'qwen', name: 'Qwen Code', commands: ['qwen'], install: npm('@qwen-code/qwen-code') },
    { id: 'cline', name: 'Cline', commands: ['cline'], install: npm('cline') },
    { id: 'kilo', name: 'Kilo Code', commands: ['kilo', 'kilocode'], install: npm('@kilocode/cli') },
    { id: 'amp', name: 'Amp', commands: ['amp'], install: npm('@ampcode/cli') },
    { id: 'droid', name: 'Factory Droid', commands: ['droid'], install: npm('droid'), monogram: true },
    { id: 'crush', name: 'Crush', commands: ['crush'], install: npm('@charmland/crush'), monogram: true },
    { id: 'kiro', name: 'Kiro CLI', commands: ['kiro-cli'], install: "irm 'https://cli.kiro.dev/install.ps1' | iex" },
    { id: 'junie', name: 'Junie', commands: ['junie'], install: npm('@jetbrains/junie') },
    { id: 'auggie', name: 'Auggie', commands: ['auggie'], install: npm('@augmentcode/auggie'), monogram: true },
    { id: 'qoder', name: 'Qoder', commands: ['qodercli'], install: npm('@qoder-ai/qodercli') },
    { id: 'codebuddy', name: 'CodeBuddy', commands: ['codebuddy'], install: npm('@tencent-ai/codebuddy-code') },
    { id: 'pi', name: 'Pi', commands: ['pi'], install: npm('@earendil-works/pi-coding-agent') },
    { id: 'openclaw', name: 'OpenClaw', commands: ['openclaw'], install: npm('openclaw') },
    { id: 'goose', name: 'Goose', commands: ['goose'] },
];

/** Arama ad veya komut adı üzerinden yapılır. Türkçe yerel ayarda "KIMI" eşleşsin diye yerelsiz küçültülür. */
export function matchesAgent(agent: Agent, query: string): boolean {
    const wanted = query.trim().toLowerCase().replace(/ı/g, 'i');
    return [agent.name, ...agent.commands].some(text => text.toLowerCase().includes(wanted));
}

const EXTENSIONS = ['.exe', '.cmd', '.bat', '.ps1'];

/** Verilen komutların PATH içindeki ilk yollarını bulur; komut çalıştırmaz. */
export function findCommands(names: string[], path: string, exists: (file: string) => boolean,
    platform: Platform = PLATFORM): Record<string, string> {
    const windows = platform === 'windows';
    const folders = path.split(windows ? ';' : ':').map(folder => folder.trim().replace(/^"|"$/g, '').replace(/[\\/]$/, '')).filter(Boolean);
    const result: Record<string, string> = {};
    for (const name of names) {
        for (const folder of folders) {
            const file = windows ? EXTENSIONS.map(extension => `${folder}\\${name}${extension}`).find(exists)
                : [`${folder}/${name}`].find(exists);
            if (file) {
                result[name] = file;
                break;
            }
        }
    }
    return result;
}

/** Terminale yazılacak kurulum komutu. PowerShell betiğiyle kurulanlar yalnızca Windows'ta önerilir. */
export const installCommand = (agent: Agent, platform: Platform = PLATFORM): string | undefined =>
    platform === 'windows' || agent.install?.startsWith('npm ') ? agent.install : undefined;

/** Kurulu ajanların kimliğinden çalıştırılacak komuta eşleme. */
export function installedAgents(found: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const agent of AGENTS) {
        const command = agent.commands.find(name =>
            found[name] && found[name].toLowerCase().includes(agent.pathHint?.[name] ?? ''));
        if (command) {
            result[agent.id] = command;
        }
    }
    return result;
}
