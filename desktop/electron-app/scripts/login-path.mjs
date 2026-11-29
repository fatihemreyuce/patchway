// macOS ve Linux'ta simgeden açılan uygulama, kullanıcının kabuğunda tanımlı PATH'i görmeyebilir;
// ajanlar "kurulu değil" görünmesin diye giriş kabuğundan okunur.
import { execFileSync } from 'node:child_process';

const MARK = '__PATCHWAY__';

/** Kabuk çıktısındaki işaretlerin arasından PATH; profil dosyalarının yazdıkları yok sayılır. */
export function parseLoginPath(output) {
    const block = output.split(MARK)[1];
    return block?.split('\n').find(line => line.startsWith('PATH='))?.slice(5) || undefined;
}

export function applyLoginPath(environment = process.env, run = execFileSync) {
    try {
        // `env` her kabukta aynı biçimde yazar; fish'te $PATH boşlukla ayrılırdı.
        const output = run(environment.SHELL || '/bin/sh', ['-ilc', `echo ${MARK}; env; echo ${MARK}`],
            { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
        const path = parseLoginPath(output);
        if (path) {
            environment.PATH = path;
        }
    } catch (error) {
        console.warn('Giriş kabuğundan PATH okunamadı', error.message);
    }
}
