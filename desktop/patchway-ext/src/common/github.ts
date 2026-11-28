const LETTERS: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };

/** GitHub'ın kabul ettiği depo adı. */
export const validRepositoryName = (name: string): boolean => /^(?!\.{1,2}$)[\w.-]{1,100}$/.test(name);

/** Klasör adından depo adı önerisi. */
export function repositoryName(folder: string): string {
    const name = folder.replace(/İ/g, 'i').toLowerCase().replace(/[çğıöşü]/g, letter => LETTERS[letter])
        .replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 100);
    return name || 'yeni-proje';
}
