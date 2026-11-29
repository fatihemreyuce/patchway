/* Çalışılan işletim sistemi; arayüzde tarayıcı kimliğinden, arka uçta Node'dan okunur. */
export type Platform = 'windows' | 'mac' | 'linux';

export const platformOf = (id: string): Platform => /^win/i.test(id) ? 'windows' : /darwin|mac/i.test(id) ? 'mac' : 'linux';

export const PLATFORM: Platform = typeof window === 'undefined' ? platformOf(process.platform)
    : platformOf(/Windows/.test(navigator.userAgent) ? 'windows' : /Mac/.test(navigator.userAgent) ? 'mac' : 'linux');
