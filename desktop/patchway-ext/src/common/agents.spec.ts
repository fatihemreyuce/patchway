import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AGENTS, findCommands, installedAgents, matchesAgent } from './agents.js';

const env = 'C:\\bin;"C:\\Program Files\\araç";;C:\\Users\\a\\AppData\\Local\\cursor-agent';
const found = (...files: string[]) => findCommands(['claude', 'grok', 'agent'], env, file => files.includes(file), 'windows');

describe('findCommands', () => {
    it('PATH klasörlerinde Windows uzantılarıyla arar', () => {
        assert.deepEqual(found('C:\\bin\\claude.cmd', 'C:\\Program Files\\araç\\grok.exe'),
            { claude: 'C:\\bin\\claude.cmd', grok: 'C:\\Program Files\\araç\\grok.exe' });
    });
    it('uzantısız dosyayı komut saymaz', () => {
        assert.deepEqual(found('C:\\bin\\claude'), {});
    });
    it('ilk bulunan klasörü alır', () => {
        assert.equal(found('C:\\bin\\grok.ps1', 'C:\\Program Files\\araç\\grok.exe').grok, 'C:\\bin\\grok.ps1');
    });
});

describe('matchesAgent', () => {
    const names = (query: string) => AGENTS.filter(agent => matchesAgent(agent, query)).map(agent => agent.id);
    it('adda veya komutta büyük küçük harfe bakmadan arar', () => {
        assert.deepEqual(names('KIMI'), ['kimi']);
        assert.deepEqual(names('kımı'), ['kimi']);
        assert.deepEqual(names('kiro-cli'), ['kiro']);
    });
    it('boş aramada hepsi eşleşir', () => {
        assert.equal(names('  ').length, AGENTS.length);
    });
});

describe('installedAgents', () => {
    it('bulunan komutu ajanla eşler', () => {
        assert.deepEqual(installedAgents({ claude: 'C:\\bin\\claude.cmd' }), { claude: 'claude' });
    });
    it('genel adlı komutu yalnızca doğru klasördeyse sayar', () => {
        assert.deepEqual(installedAgents({ agent: 'C:\\bin\\agent.exe' }), {});
        assert.deepEqual(installedAgents({ agent: 'C:\\Users\\a\\AppData\\Local\\cursor-agent\\agent.ps1' }), { cursor: 'agent' });
    });
    it('kurulum komutu tek satırdır; yazılınca kendiliğinden çalışmaz', () => {
        assert.deepEqual(AGENTS.filter(agent => /[\r\n]/.test(agent.install ?? '')), []);
    });
    it('her ajanın kimliği ayrıdır', () => {
        assert.equal(new Set(AGENTS.map(agent => agent.id)).size, AGENTS.length);
    });
});
