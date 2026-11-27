import type { ProcessResult } from './test-runs.js';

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
