import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { iconFor, ICONS } from './file-icons.js';
import { LOGOS } from './language-logos.js';

describe('iconFor', () => {
    const files: [string, string][] = [
        ['a.ts', 'ts'], ['A.TSX', 'react'], ['a.jsx', 'react'], ['a.mjs', 'js'], ['sepet.test.ts', 'test'], ['a.spec.tsx', 'test'],
        ['package.json', 'package'], ['package-lock.json', 'lock'], ['tsconfig.json', 'config'], ['vite.config.ts', 'config'],
        ['a.json', 'json'], ['README.md', 'markdown'], ['notlar.txt', 'doc'], ['a.css', 'css'], ['a.scss', 'sass'], ['a.html', 'html'], ['a.xml', 'markup'], ['a.png', 'image'],
        ['.gitignore', 'git'], ['.env.local', 'lock'], ['LICENSE', 'file'],
        ['a.c', 'c'], ['a.h', 'header'], ['a.cpp', 'cpp'], ['a.hpp', 'header'], ['a.cs', 'csharp'], ['a.py', 'python'],
        ['A.PYW', 'python'], ['a.ipynb', 'python'], ['A.java', 'java'], ['a.kt', 'kotlin'], ['a.go', 'go'], ['a.rs', 'rust'],
        ['a.rb', 'ruby'], ['a.php', 'php'], ['a.swift', 'swift'], ['a.dart', 'dart'], ['a.lua', 'lua'], ['a.r', 'rlang'],
        ['a.sh', 'bash'], ['a.ps1', 'powershell'], ['a.bat', 'shell'], ['a.sql', 'database'], ['a.db', 'database'],
        ['a.vue', 'vue'], ['a.svelte', 'svelte'], ['a.csv', 'table'], ['a.xlsx', 'table'], ['a.pdf', 'pdf'], ['a.zip', 'archive'],
        ['Dockerfile', 'docker'], ['docker-compose.yml', 'docker'], ['Makefile', 'config'], ['CMakeLists.txt', 'config'],
        ['requirements.txt', 'package'], ['pyproject.toml', 'package'], ['Cargo.toml', 'package'], ['go.mod', 'package'],
        ['pom.xml', 'package'], ['Cargo.lock', 'lock'],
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
    it('logolar tek başına çizilebilen SVG belgeleridir', () => {
        for (const [key, logo] of Object.entries(LOGOS)) {
            assert.match(logo.svg, /^<svg[^>]*xmlns=[^>]*viewBox=|^<svg[^>]*viewBox=[^>]*xmlns=/, key);
        }
    });
    it('her anahtarın tek bir çizimi vardır', () => {
        assert.deepEqual(Object.keys(LOGOS).filter(key => key in ICONS), []);
    });
    it('her anahtarın bir çizimi vardır', () => {
        for (const [name] of files) {
            const key = iconFor(name, false);
            assert.ok(key in ICONS || key in LOGOS, key);
        }
        assert.ok(['folder', 'source', 'tests', 'vendor'].every(key => ICONS[key as keyof typeof ICONS]));
    });
});
