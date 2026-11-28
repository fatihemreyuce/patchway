/** `not-run`: komut hiç başlatılamadı. `unknown`: sonuç anlaşılamadı; başarı sayılmaz. */
export type TestStatus = 'passed' | 'failed' | 'cancelled' | 'not-run' | 'unknown';
export interface ProcessResult { exitCode: number | null; output: string; cancelled: boolean; error?: string }
export interface Outcome { status: TestStatus; passed?: number; failed?: number }
export interface TestRun extends Outcome {
    command: string;
    startedAt: string;
    finishedAt: string;
    output: string;
}

const STATUSES: TestStatus[] = ['passed', 'failed', 'cancelled', 'not-run', 'unknown'];

export const stripColors = (text: string): string => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');

/** node:test, Vitest, Jest ve pytest özetlerinden sayıları okur. */
function counts(output: string): { passed: number; failed: number } | undefined {
    const node = [/^(?:ℹ|#) pass (\d+)\s*$/gm, /^(?:ℹ|#) fail (\d+)\s*$/gm].map(pattern => [...output.matchAll(pattern)].at(-1)?.[1]);
    if (node[0] !== undefined && node[1] !== undefined) {
        return { passed: Number(node[0]), failed: Number(node[1]) };
    }
    const summary = [...output.matchAll(/^(?:\s*Tests:?\s+.*(?:passed|failed).*|=+ .*(?:passed|failed).* in [\d.]+s.*)$/gm)].at(-1)?.[0];
    if (!summary) {
        return undefined;
    }
    const count = (word: string) => Number(summary.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
    return { passed: count('passed'), failed: count('failed') };
}

export function classify(result: ProcessResult): Outcome {
    if (result.cancelled) {
        return { status: 'cancelled' };
    }
    if (result.error) {
        return { status: 'not-run' };
    }
    const found = counts(stripColors(result.output));
    if (result.exitCode === null) {
        return { status: 'unknown', ...found };
    }
    if (result.exitCode !== 0) {
        return { status: 'failed', ...found };
    }
    // Başarılı çıkış kodu, hiç test çalışmadıysa veya özet hata bildiriyorsa güvenilmez.
    const doubtful = found && (found.failed > 0 || found.passed === 0);
    return { status: doubtful ? 'unknown' : 'passed', ...found };
}

export function parseRuns(text: string): TestRun[] {
    return text.split('\n').flatMap(line => {
        try {
            const run = JSON.parse(line);
            const valid = STATUSES.includes(run?.status)
                && [run.command, run.startedAt, run.finishedAt, run.output].every(value => typeof value === 'string');
            return valid ? [run as TestRun] : [];
        } catch {
            return [];
        }
    });
}

/**
 * `before`: görev başlamadan biten son çalıştırma. `after`: görev bittikten sonra,
 * sıradaki görev başlamadan önce başlayan son çalıştırma. Aradakiler sayılmaz.
 */
export function resultsFor(task: { startedAt: string; endedAt?: string; next?: string },
    runs: TestRun[]): { before?: TestRun; after?: TestRun } {
    const time = (value: string) => Date.parse(value);
    const before = runs.filter(run => time(run.finishedAt) <= time(task.startedAt)).at(-1);
    const after = task.endedAt === undefined ? undefined : runs.filter(run => time(run.startedAt) >= time(task.endedAt!)
        && (task.next === undefined || time(run.startedAt) < time(task.next))).at(-1);
    return { before, after };
}

/** Öneri için içeriği okunması gereken proje dosyaları. */
export const MANIFESTS = ['package.json', 'pyproject.toml', 'requirements.txt'];

function npmTest(packageJson: string | undefined): boolean {
    try {
        const test = JSON.parse(packageJson ?? '').scripts?.test;
        return typeof test === 'string' && !test.includes('no test specified');
    } catch {
        return false;
    }
}

/**
 * Proje köküne bakarak test komutu önerir; test izi yoksa boş döner.
 * @param files kökteki dosya adları; `MANIFESTS` içindekilerin değeri içeriktir
 */
export function suggestCommand(files: Record<string, string>): string {
    const has = (name: string) => name in files;
    if (npmTest(files['package.json'])) {
        return 'npm test';
    }
    if (has('Cargo.toml')) {
        return 'cargo test';
    }
    if (has('go.mod')) {
        return 'go test ./...';
    }
    if (has('pom.xml')) {
        return 'mvn test';
    }
    if (Object.keys(files).some(name => /\.(sln|slnx|csproj)$/i.test(name))) {
        return 'dotnet test';
    }
    if (has('pytest.ini') || /\[tool\.pytest/.test(files['pyproject.toml'] ?? '') || /^pytest\b/m.test(files['requirements.txt'] ?? '')) {
        return 'pytest';
    }
    return '';
}
