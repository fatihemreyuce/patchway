import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { keyLabel, Shortcut, SHORTCUTS } from './shortcuts.js';

describe('SHORTCUTS', () => {
    const keys = SHORTCUTS.map(shortcut => shortcut.key);
    it('her kısayol ve her komut tektir', () => {
        assert.equal(new Set(keys).size, keys.length);
        assert.equal(new Set(SHORTCUTS.map(shortcut => shortcut.id)).size, SHORTCUTS.length);
    });
    it('Türkçe klavyede AltGr ile çakışan Ctrl+Alt kullanılmaz', () => {
        assert.deepEqual(keys.filter(key => key.includes('ctrl') && key.split('+').includes('alt')), []);
    });
    it('editörün ve hazır eklentilerin Alt+Shift tuşlarını ezmez', () => {
        // Monaco ve references-view eklentisinde tanımlı olanlar.
        const taken = ['a', 'f', 'h', 'i', 'o', '.', 'left', 'right', 'up', 'down', 'f8', 'f12'].map(key => `alt+shift+${key}`);
        assert.deepEqual(keys.filter(key => taken.includes(key)), []);
    });
    it('terminale ait olabilecek Alt harfleri yalnızca editörde çalışır', () => {
        const all: readonly Shortcut[] = SHORTCUTS;
        const letters = all.filter(shortcut => /^alt\+[a-z]$/.test(shortcut.key));
        assert.deepEqual(letters.filter(shortcut => shortcut.when !== 'editorTextFocus'), []);
    });
    it('ekranda okunur biçimde yazılır', () => {
        assert.equal(keyLabel('ctrlcmd+shift+e', 'windows'), 'Ctrl+Shift+E');
        assert.equal(keyLabel('alt+shift+enter', 'windows'), 'Alt+Shift+Enter');
        assert.equal(keyLabel('f7'), 'F7');
    });
});
