import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { changes, checksumFor, newer, parseRelease, updateMethod } from './update.js';

const base = 'https://github.com/fatihemreyuce/patchway/releases/download/v0.3.0/';
const release = (change: object = {}) => ({
    tag_name: 'v0.3.0', body: '## Changes\n\n- **Themes** and [more](https://x.test)\n- `secret` scan\n\n## Download\n\n- file\n',
    assets: ['Patchway-Setup-windows-x64.exe', 'Patchway-linux-x86_64.AppImage', 'SHA256SUMS.txt']
        .map(name => ({ name, browser_download_url: base + name, size: 10 })),
    ...change,
});

describe('güncelleme', () => {
    it('yalnızca daha büyük düz sürümü yeni sayar', () => {
        assert.ok(newer('0.2.0', '0.1.9') && newer('v1.0.0', '0.9.9') && newer('0.1.10', '0.1.9'));
        assert.ok(!newer('0.1.1', '0.1.1') && !newer('0.1.0', '0.2.0') && !newer('0.3.0-beta', '0.2.0') && !newer('bozuk', '0.1.0'));
    });

    it('uygulama içi kurulum yalnızca paketli Windows ve AppImage içindir', () => {
        assert.equal(updateMethod('win32', true, undefined), 'installer');
        assert.equal(updateMethod('linux', true, '/a.AppImage'), 'appimage');
        assert.equal(updateMethod('linux', true, undefined), 'page');
        assert.equal(updateMethod('darwin', true, undefined), 'page');
        assert.equal(updateMethod('win32', false, undefined), 'page');
        assert.equal(updateMethod('win32', true, undefined, 'arm64'), 'page');
    });

    it('sürüm notundaki değişiklikleri düz metin olarak alır', () => {
        assert.deepEqual(changes(release().body), ['Themes and more', 'secret scan']);
        assert.deepEqual(changes('## Download\n- x'), []);
        assert.deepEqual(changes('## Changes\r\n- son bölüm'), ['son bölüm']);
    });

    it('taslak ve ön sürümü atlar; yabancı adresli veya özetsiz dosyayı indirmez', () => {
        assert.equal(parseRelease(release(), 'installer')?.asset?.name, 'Patchway-Setup-windows-x64.exe');
        assert.equal(parseRelease(release(), 'page')?.asset, undefined);
        assert.equal(parseRelease(release({ draft: true }), 'installer'), undefined);
        assert.equal(parseRelease(release({ prerelease: true }), 'installer'), undefined);
        assert.equal(parseRelease({ message: 'Not Found' }, 'installer'), undefined);
        const foreign = release();
        foreign.assets[0].browser_download_url = 'https://github.com/baskasi/patchway/releases/download/v0.3.0/Patchway-Setup-windows-x64.exe';
        assert.equal(parseRelease(foreign, 'installer')?.asset, undefined);
        assert.equal(parseRelease(release({ assets: release().assets.slice(0, 2) }), 'installer')?.asset, undefined);
    });

    it('özet dosyasından adı tam eşleşen satırı okur', () => {
        const sum = 'a'.repeat(64);
        assert.equal(checksumFor(`${'b'.repeat(64)}  x.exe.bak\n${sum} *x.exe\r\n`, 'x.exe'), sum);
        assert.equal(checksumFor('kısa  x.exe', 'x.exe'), undefined);
    });
});
