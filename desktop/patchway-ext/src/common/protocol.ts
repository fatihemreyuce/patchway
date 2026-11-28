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
    cancel(id: string): Promise<void>;
}

export const TEST_RUNNER_PATH = '/services/patchway-test-runner';
export const TestRunner = Symbol('PatchwayTestRunner');
export interface TestRunner {
    /** Komutu proje klasöründe kabukta çalıştırır. @param id iptal için çağıranın verdiği kimlik */
    run(root: string, command: string, id: string): Promise<ProcessResult>;
    cancel(id: string): Promise<void>;
}

export const MAINTENANCE_PATH = '/services/patchway-maintenance';
export const Maintenance = Symbol('PatchwayMaintenance');
export interface Maintenance {
    /** İlk dosya kopyalarını hazırlar ve eski görüntüleri temizler. @param root projenin dosya yolu */
    prepare(root: string): Promise<void>;
    /** Elle görev sınırı: proje dosyalarının kopyasını alıp görevi başlatır veya bitirir. */
    manual(root: string, action: 'start' | 'stop', title: string): Promise<void>;
    /** Bu bilgisayarda PATH içinde bulunan komutlar ve yolları. */
    commands(names: string[]): Promise<Record<string, string>>;
}
