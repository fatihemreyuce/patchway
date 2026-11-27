// Yerleşik dil eklentilerinin yerini bildirip Theia'nın ana sürecini başlatır.
import { join } from 'node:path';

process.env.THEIA_DEFAULT_PLUGINS ??= `local-dir:${join(import.meta.dirname, '../../plugins')}`;
await import('../lib/backend/electron-main.js');
