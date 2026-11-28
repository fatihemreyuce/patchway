import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addPatchwayHooks, patchwayHookStatus } from './hook-settings.js';

const MATCHER = 'Read|Edit|Write|Bash|PowerShell';

describe('addPatchwayHooks', () => {
    it('boş ayara üç olayı ekler', () => {
        const result = JSON.parse(addPatchwayHooks(undefined));
        assert.deepEqual(Object.keys(result.hooks), ['UserPromptSubmit', 'PostToolUse', 'Stop', 'Notification', 'PreToolUse']);
        assert.equal(result.hooks.PostToolUse[0].matcher, MATCHER);
        assert.deepEqual(result.hooks.Stop[0].hooks[0].args, ['${CLAUDE_PROJECT_DIR}/.patchway/hook.mjs']);
        assert.equal(result.hooks.Stop[0].hooks[0].command, 'node');
    });

    it('kullanıcının mevcut ayarlarını ve hook’larını korur', () => {
        const mine = { type: 'command', command: 'benim.sh' };
        const before = JSON.stringify({ permissions: { allow: ['Read'] }, hooks: { Stop: [{ hooks: [mine] }] } });
        const result = JSON.parse(addPatchwayHooks(before));
        assert.deepEqual(result.permissions, { allow: ['Read'] });
        assert.equal(result.hooks.Stop.length, 2);
        assert.deepEqual(result.hooks.Stop[0].hooks[0], mine);
    });

    it('ikinci kez çalışınca kopya eklemez', () => {
        const once = addPatchwayHooks(undefined);
        assert.equal(addPatchwayHooks(once), once);
    });

    it('okunamayan ayarın üzerine yazmaz', () => {
        assert.throws(() => addPatchwayHooks('{ bozuk'));
        assert.throws(() => addPatchwayHooks('[1]'));
        assert.throws(() => addPatchwayHooks('{"hooks":{"Stop":"x"}}'));
    });

    it('bağlantının durumunu söyler', () => {
        assert.equal(patchwayHookStatus(undefined), 'none');
        assert.equal(patchwayHookStatus('{ bozuk'), 'none');
        assert.equal(patchwayHookStatus('{"hooks":{}}'), 'none');
        assert.equal(patchwayHookStatus(addPatchwayHooks(undefined)), 'current');
    });

    it('kısa zaman aşımlı eski kurulumu güncel saymaz', () => {
        const old = addPatchwayHooks(undefined).replace(/"timeout": 30/g, '"timeout": 10');
        assert.equal(patchwayHookStatus(old), 'outdated');
        assert.equal(addPatchwayHooks(old), addPatchwayHooks(undefined));
    });

    it('eski bağlantıyı kullanıcının hook’larını koruyarak günceller', () => {
        const old = JSON.parse(addPatchwayHooks(undefined));
        const ours = old.hooks.PostToolUse[0].hooks[0];
        const mine = { type: 'command', command: 'benim.sh' };
        old.hooks.PostToolUse = [{ matcher: 'Read|Edit|Write', hooks: [mine, ours] }];
        const before = JSON.stringify(old);
        assert.equal(patchwayHookStatus(before), 'outdated');

        const after = addPatchwayHooks(before);
        assert.equal(patchwayHookStatus(after), 'current');
        assert.deepEqual(JSON.parse(after).hooks.PostToolUse, [
            { matcher: 'Read|Edit|Write', hooks: [mine] },
            { matcher: MATCHER, hooks: [ours] },
        ]);
    });
});
