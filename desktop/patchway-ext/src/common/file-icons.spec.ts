import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { iconFor, ICONS } from './file-icons.js';

describe('iconFor', () => {
    const files: [string, string][] = [
        ['a.ts', 'ts'], ['A.TSX', 'react'], ['a.jsx', 'react'], ['a.mjs', 'js'], ['sepet.test.ts', 'test'], ['a.spec.tsx', 'test'],
        ['package.json', 'package'], ['package-lock.json', 'lock'], ['tsconfig.json', 'config'], ['vite.config.ts', 'config'],
        ['a.json', 'json'], ['README.md', 'doc'], ['a.css', 'style'], ['a.html', 'markup'], ['a.png', 'image'],
        ['.gitignore', 'git'], ['.env.local', 'lock'], ['LICENSE', 'file'],
    ];
    for (const [name, key] of files) {
        it(`${name} -> ${key}`, () => assert.equal(iconFor(name, false), key));
    }
    it('özel klasörleri ayırır', () => {
        assert.equal(iconFor('src', true), 'source');
        assert.equal(iconFor('__tests__', true), 'tests');
        assert.equal(iconFor('node_modules', true), 'vendor');
        assert.equal(iconFor('lib.ts', true), 'folder');
    });
    it('her anahtarın bir çizimi vardır', () => {
        for (const [name] of files) {
            assert.ok(ICONS[iconFor(name, false)]);
        }
        assert.ok(['folder', 'source', 'tests', 'vendor'].every(key => ICONS[key as keyof typeof ICONS]));
    });
});
