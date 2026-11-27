// hook/hook.mjs dosyasını uygulamanın projelere yazabileceği bir TypeScript sabitine çevirir.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const script = readFileSync(join(root, 'hook/hook.mjs'), 'utf8').replace(/\r\n/g, '\n');
writeFileSync(join(root, 'src/common/hook-script.ts'),
    '// Üretilen dosya: hook/hook.mjs dosyasını düzenle.\n' +
    `/** Projeye \`.patchway/hook.mjs\` olarak yazılan betik. */\nexport const HOOK_SCRIPT = ${JSON.stringify(script)};\n`);
