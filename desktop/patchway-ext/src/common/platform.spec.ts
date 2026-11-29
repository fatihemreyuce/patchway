import * as assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it } from 'node:test';
import { AGENTS, findCommands, installCommand } from './agents.js';
import { platformOf } from './platform.js';
import { keyLabel } from './shortcuts.js';

describe('işletim sistemine göre davranış', () => {
    it('sistemi tanır', () => {
        assert.deepEqual(['win32', 'darwin', 'linux'].map(platformOf), ['windows', 'mac', 'linux']);
    });
    it('macOS ve Linux’ta komutları iki noktayla ayrılan yolda uzantısız arar', () => {
        const files = ['/usr/bin/codex', '/home/a/.local/bin/claude', '/usr/bin/grok.exe'];
        const found = findCommands(['claude', 'codex', 'grok'], '/home/a/.local/bin/:/usr/bin', file => files.includes(file), 'linux');
        assert.deepEqual(found, { claude: '/home/a/.local/bin/claude', codex: '/usr/bin/codex' });
    });
    it('PowerShell betiğiyle kurulan ajan için Windows dışında komut önermez', () => {
        const agent = (id: string) => AGENTS.find(candidate => candidate.id === id)!;
        assert.equal(installCommand(agent('claude'), 'mac'), agent('claude').install);
        assert.equal(installCommand(agent('grok'), 'linux'), undefined);
        assert.ok(installCommand(agent('grok'), 'windows'));
    });
    it('macOS’ta tuşları Mac adlarıyla yazar', () => {
        assert.equal(keyLabel('ctrlcmd+shift+e', 'mac'), 'Cmd+Shift+E');
        assert.equal(keyLabel('alt+t', 'mac'), 'Option+T');
        assert.equal(keyLabel('ctrlcmd+j', 'linux'), 'Ctrl+J');
    });
    it('giriş kabuğunun PATH değerini profil yazılarından ayırır', async () => {
        const script = pathToFileURL(join(import.meta.dirname, '../../../electron-app/scripts/login-path.mjs')).href;
        const { parseLoginPath, applyLoginPath } = await import(script);
        assert.equal(parseLoginPath('hoş geldin\nPATH=/yanlis\n__PATCHWAY__\nHOME=/h\nPATH=/a:/b\n__PATCHWAY__\n'), '/a:/b');
        assert.equal(parseLoginPath('bozuk'), undefined);
        const environment = { PATH: '/eski', SHELL: '/bin/zsh' };
        applyLoginPath(environment, () => { throw new Error('zaman aşımı'); });
        assert.equal(environment.PATH, '/eski');
        applyLoginPath(environment, () => '__PATCHWAY__\nPATH=/yeni\n__PATCHWAY__');
        assert.equal(environment.PATH, '/yeni');
    });
});
