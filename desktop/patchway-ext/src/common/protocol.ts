import type { SecretFinding } from './secrets.js';
import type { LogLine, ServerState } from './servers.js';
import type { Release, UpdateMethod } from './update.js';
import type { GitCommit, GitFile, GitStatus } from './git.js';
import type { ProcessResult } from './test-runs.js';

export type GitRepository = GitStatus & { /** Depo kökünün dosya yolu. */ root: string };

export const GIT_PATH = '/services/patchway-git';
export const Git = Symbol('PatchwayGit');
export interface Git {
    /** Klasör bir depoda değilse tanımsız. */
    status(folder: string): Promise<GitRepository | undefined>;
    /** Dosyanın son commit'teki içeriği; yoksa boş. */
    original(root: string, path: string): Promise<string>;
    /** Commit'e girecek satırlardaki olası sırlar; değerler gizlenmiş döner. */
    secrets(root: string, files: GitFile[]): Promise<SecretFinding[]>;
    /** Yalnızca verilen dosyaları commit eder. */
    commit(root: string, files: GitFile[], message: string): Promise<void>;
    push(root: string): Promise<void>;
    /** Yalnızca ileri sarar; birleştirme gerekiyorsa hata verir. */
    pull(root: string): Promise<void>;
    log(root: string): Promise<GitCommit[]>;
    branches(root: string): Promise<string[]>;
    switch(root: string, branch: string, create: boolean): Promise<void>;
    /** İzlenen dosyaları son commit'teki haline döndürür, yeni dosyaları hazırlıktan çıkarır. */
    restore(root: string, files: GitFile[]): Promise<void>;
    /** Klasörde `main` dalıyla yeni depo başlatır. */
    init(folder: string): Promise<void>;
    setRemote(root: string, url: string): Promise<void>;
}

export interface GitHubRepository {
    /** `sahip/ad` biçiminde. */
    name: string;
    url: string;
    private: boolean;
}

export interface DuelFile { path: string; added?: number; removed?: number }

export const DUEL_PATH = '/services/patchway-duel';
export const Duel = Symbol('PatchwayDuel');
export interface Duel {
    /** Son commit'ten ayrı çalışma klasörleri açar. `dirty`: ana klasörde commit edilmemiş değişiklik var. */
    create(root: string, count: number): Promise<{ base: string; folders: string[]; dirty: boolean }>;
    changes(folder: string, base: string): Promise<DuelFile[]>;
    /** Seçilen klasörün farkını ana projeye uygular; çakışma varsa hiçbir dosyaya dokunmaz. */
    apply(root: string, folder: string, base: string): Promise<void>;
    remove(root: string, folders: string[]): Promise<void>;
}

export const GITHUB_PATH = '/services/patchway-github';
export const GitHub = Symbol('PatchwayGitHub');
export interface GitHub {
    /** Kayıtlı hesaplar; kimlik yöneticisi yoksa tanımsız. */
    accounts(): Promise<string[] | undefined>;
    /** Tarayıcıda giriş açar ve tamamlanmasını bekler. */
    login(): Promise<void>;
    repositories(account: string): Promise<GitHubRepository[]>;
    create(account: string, name: string, isPrivate: boolean): Promise<GitHubRepository>;
}

/** Kurulu ajan veya kullanıcının kendi komutu. */
export type WriterChoice = { agent: string } | { command: string };

export const COMMIT_WRITER_PATH = '/services/patchway-commit-writer';
export const CommitWriter = Symbol('PatchwayCommitWriter');
export interface CommitWriter {
    /** Seçili dosyaların farkını ajana verip commit mesajını döndürür. @param id iptal için çağıranın verdiği kimlik */
    write(root: string, files: GitFile[], choice: WriterChoice, id: string): Promise<string>;
    /** Hazır bir isteği ajana boş bir klasörde sorar ve yanıtını döndürür. */
    ask(prompt: string, choice: WriterChoice, id: string): Promise<string>;
    cancel(id: string): Promise<void>;
}

export const TEST_RUNNER_PATH = '/services/patchway-test-runner';
export const TestRunner = Symbol('PatchwayTestRunner');
export interface TestRunner {
    /** Komutu proje klasöründe kabukta çalıştırır. @param id iptal için çağıranın verdiği kimlik */
    run(root: string, command: string, id: string): Promise<ProcessResult>;
    cancel(id: string): Promise<void>;
}

export const SERVERS_PATH = '/services/patchway-servers';
export const Servers = Symbol('PatchwayServers');
export interface Servers {
    /** Komutu proje klasöründe kabukta başlatır ve çalışır bırakır; zaten çalışıyorsa bir şey yapmaz. */
    start(root: string, id: string, command: string): Promise<void>;
    stop(id: string): Promise<void>;
    states(): Promise<ServerState[]>;
    log(id: string): Promise<LogLine[]>;
}

export interface UpdateDownload {
    state: 'idle' | 'loading' | 'ready' | 'failed';
    received: number;
    total: number;
    error?: string;
}

export const UPDATER_PATH = '/services/patchway-updater';
export const Updater = Symbol('PatchwayUpdater');
export interface Updater {
    method(): Promise<UpdateMethod>;
    /** Kurulu paketten çalışılıyor. */
    packaged(): Promise<boolean>;
    /** GitHub'daki son sürüm; yoksa tanımsız. */
    check(): Promise<Release | undefined>;
    /** Son denetlenen sürümün paketini indirmeye başlar. */
    start(): Promise<void>;
    progress(): Promise<UpdateDownload>;
    /** İndirilen paketin kurulumunu başlatır; çağıran uygulamayı kapatır. */
    install(): Promise<void>;
}

export const MAINTENANCE_PATH = '/services/patchway-maintenance';
export const Maintenance = Symbol('PatchwayMaintenance');
export interface Maintenance {
    /** İlk dosya kopyalarını hazırlar ve eski görüntüleri temizler. @param root projenin dosya yolu */
    prepare(root: string): Promise<void>;
    /** Elle görev sınırı: proje dosyalarının kopyasını alıp görevi başlatır veya bitirir. */
    manual(root: string, action: 'start' | 'stop', title: string): Promise<void>;
    /** Arka ucun hata iletilerini arayüzle aynı dilde vermesi için. */
    language(id: string): Promise<void>;
    /** Bu bilgisayarda PATH içinde bulunan komutlar ve yolları. */
    commands(names: string[]): Promise<Record<string, string>>;
}
