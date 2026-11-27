export const MAINTENANCE_PATH = '/services/patchway-maintenance';
export const Maintenance = Symbol('PatchwayMaintenance');
export interface Maintenance {
    /** İlk dosya kopyalarını hazırlar ve eski görüntüleri temizler. @param root projenin dosya yolu */
    prepare(root: string): Promise<void>;
}
