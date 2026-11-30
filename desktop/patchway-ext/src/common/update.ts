/*
 * Güncelleme: GitHub'daki son sürüm sorulur. Hiçbir şey kullanıcı istemeden indirilmez veya
 * kurulmaz. Windows kurulumu ve AppImage uygulama içinden güncellenir; macOS ve .deb paketlerinde
 * indirme sayfası açılır.
 */
export const REPOSITORY = 'fatihemreyuce/patchway';
export const LATEST_URL = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${REPOSITORY}/releases/latest`;
export const CHECKSUMS = 'SHA256SUMS.txt';

export type UpdateMethod = 'installer' | 'appimage' | 'page';

export interface Release {
    version: string;
    /** Sürüm notlarının "Changes" bölümündeki maddeler. */
    notes: string[];
    /** Uygulama içinden kurulabiliyorsa indirilecek dosya. */
    asset?: { name: string; url: string; size: number; checksums: string };
}

export const assetName = (method: UpdateMethod): string | undefined =>
    method === 'installer' ? 'Patchway-Setup-windows-x64.exe' : method === 'appimage' ? 'Patchway-linux-x86_64.AppImage' : undefined;

export function updateMethod(platform: string, packaged: boolean, appImage: string | undefined, arch = 'x64'): UpdateMethod {
    if (!packaged || arch !== 'x64') {
        return 'page';
    }
    return platform === 'win32' ? 'installer' : platform === 'linux' && appImage ? 'appimage' : 'page';
}

const numbers = (version: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version.trim())?.slice(1).map(Number);

/** Yalnızca düz `a.b.c` sürümleri karşılaştırılır; tanınmayan sürüm yeni sayılmaz. */
export function newer(candidate: string, current: string): boolean {
    const a = numbers(candidate);
    const b = numbers(current);
    if (!a || !b) {
        return false;
    }
    const at = a.findIndex((value, i) => value !== b[i]);
    return at >= 0 && a[at] > b[at];
}

/** Maddeler düz metne çevrilir; biçimlendirme ve bağlantı adresleri atılır. */
export function changes(body: string): string[] {
    const section = /^##\s+Changes\s*$([\s\S]*?)(?=^##\s|^---|(?![\s\S]))/m.exec(body.replace(/\r/g, ''))?.[1] ?? '';
    return section.split('\n').filter(line => /^[-*]\s+/.test(line))
        .map(line => line.replace(/^[-*]\s+/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`_]{1,2}([^*`]+)[*`_]{1,2}/g, '$1').trim())
        .slice(0, 8);
}

const trusted = (url: unknown): url is string =>
    typeof url === 'string' && url.startsWith(`https://github.com/${REPOSITORY}/releases/download/`);

export function parseRelease(value: any, method: UpdateMethod): Release | undefined {
    const version = typeof value?.tag_name === 'string' ? value.tag_name.replace(/^v/, '') : '';
    if (!numbers(version) || value.draft || value.prerelease) {
        return undefined;
    }
    const assets: any[] = Array.isArray(value.assets) ? value.assets : [];
    const find = (name: string | undefined) => assets.find(asset => asset?.name === name && trusted(asset.browser_download_url));
    const file = find(assetName(method));
    const sums = find(CHECKSUMS);
    return {
        version,
        notes: changes(typeof value.body === 'string' ? value.body : ''),
        // Özeti olmayan sürüm uygulama içinden kurulmaz.
        ...(file && sums ? { asset: { name: file.name, url: file.browser_download_url, size: Number(file.size) || 0, checksums: sums.browser_download_url } } : {}),
    };
}

export const checksumFor = (sums: string, name: string): string | undefined =>
    sums.split('\n').map(line => /^([a-f0-9]{64})\s+\*?(.+?)\s*$/i.exec(line)).find(found => found?.[2] === name)?.[1].toLowerCase();
