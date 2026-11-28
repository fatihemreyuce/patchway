import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { COMMANDS, HIDDEN, SUBMENUS } from './menu-tr.js';

describe('menü çevirisi', () => {
    it('her komutun Türkçe adı ve simgesi vardır', () => {
        for (const [id, [label, icon]] of Object.entries(COMMANDS)) {
            assert.ok(label.trim(), id);
            assert.match(icon, /^[a-z-]+$/, id);
        }
    });
    it('gizlenen komut ayrıca çevrilmez', () => {
        assert.deepEqual(HIDDEN.filter(id => id in COMMANDS), []);
    });
    it('ana menü başlıklarının hepsi çevrilidir', () => {
        for (const title of ['File', 'Edit', 'Selection', 'View', 'Go', 'Run', 'Terminal', 'Help', 'Preferences']) {
            assert.ok(SUBMENUS[title], title);
        }
    });
});
