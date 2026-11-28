// Yerleşik dil eklentilerinin yerini bildirip Theia'nın ana sürecini başlatır.
import { app } from 'electron';
import { join } from 'node:path';

// Kurulu uygulamada eklentiler kaynak klasörünün yanında durur.
const plugins = app.isPackaged ? join(process.resourcesPath, 'plugins') : join(import.meta.dirname, '../../plugins');
process.env.THEIA_DEFAULT_PLUGINS ??= `local-dir:${plugins}`;
// Geliştirme sürümünde pencere ve görev çubuğu da Patchway simgesini gösterir.
app.on('browser-window-created', (_, window) => window.setIcon(join(import.meta.dirname, '../resources/icon.ico')));
await import('../lib/backend/electron-main.js');
