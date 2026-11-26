import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addPatchwayHooks, hasPatchwayHooks } from './hook-settings.js';

describe('addPatchwayHooks', () => {
    it('boş ayara üç olayı ekler', () => {
        const result = JSON.parse(addPatchwayHooks(undefined));
        assert.deepEqual(Object.keys(result.hooks), ['UserPromptSubmit', 'PostToolUse', 'Stop']);
        assert.equal(result.hooks.PostToolUse[0].matcher, 'Read|Edit|Write');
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

    it('bağlantının kurulu olup olmadığını söyler', () => {
        assert.equal(hasPatchwayHooks(undefined), false);
        assert.equal(hasPatchwayHooks('{ bozuk'), false);
        assert.equal(hasPatchwayHooks(addPatchwayHooks(undefined)), true);
    });
});
