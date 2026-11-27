import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tasksFromLog, withoutImages } from './events.js';

describe('withoutImages', () => {
    it('görselleri bağlantıya çevirir, diğer metne dokunmaz', () => {
        assert.equal(withoutImages('Bak: ![iz](https://x.test/a.png) ve !![b][r]. Harika!'),
            'Bak: [iz](https://x.test/a.png) ve [b][r]. Harika!');
    });
});

const line = (event: object, at = '2026-11-26T17:00:00.000Z') => JSON.stringify({ at, ...event });
const prompt = (text: string, session = 's1') => line({ hook_event_name: 'UserPromptSubmit', session_id: session, prompt: text });
const use = (name: string, input: object, session = 's1') =>
    line({ hook_event_name: 'PostToolUse', session_id: session, tool_name: name, tool_input: input });
const tool = (name: string, file: string, session = 's1') => use(name, { file_path: file }, session);
const stop = (message = 'Bitti.', session = 's1') =>
    line({ hook_event_name: 'Stop', session_id: session, last_assistant_message: message });

describe('tasksFromLog', () => {
    it('gönderilen görevi çalışıyor olarak gösterir', () => {
        const [task] = tasksFromLog(prompt('testi düzelt'));
        assert.equal(task.title, 'testi düzelt');
        assert.equal(task.status, 'running');
        assert.equal(task.startedAt, '2026-11-26T17:00:00.000Z');
    });

    it('okunan ve düzenlenen dosyaları göreve ekler, aynı adımı tekrarlamaz', () => {
        const [task] = tasksFromLog([
            prompt('a'), tool('Read', 'C:\\p\\cart.ts'), tool('Edit', 'C:\\p\\cart.ts'),
            tool('Edit', 'C:\\p\\cart.ts'), tool('Write', 'C:\\p\\new.ts'),
        ].join('\n'));
        assert.deepEqual(task.steps, [
            { verb: 'read', target: 'C:\\p\\cart.ts' },
            { verb: 'edit', target: 'C:\\p\\cart.ts' },
            { verb: 'edit', target: 'C:\\p\\new.ts' },
        ]);
    });

    it('çalıştırılan komutu açıklamasıyla, açıklama yoksa kendisiyle gösterir', () => {
        const [task] = tasksFromLog([
            prompt('a'),
            use('Bash', { command: 'npm test', description: 'Testleri çalıştırır' }),
            use('PowerShell', { command: 'Get-ChildItem' }),
            use('Bash', { description: 'komutsuz' }),
        ].join('\n'));
        assert.deepEqual(task.steps, [
            { verb: 'run', target: 'Testleri çalıştırır', detail: 'npm test' },
            { verb: 'run', target: 'Get-ChildItem', detail: 'Get-ChildItem' },
        ]);
    });

    const mentions: [string, string[]][] = [
        ['@sepet.js i daha kapsamlı yaz', ['sepet.js']],
        ["@sepet.js'i düzelt, @src/lib/cart.ts, sonra yine @sepet.js.", ['sepet.js', 'src/lib/cart.ts']],
        ['şuna bak @"örnek klasör/not dosyası.md" lütfen', ['örnek klasör/not dosyası.md']],
        ['ali@ornek.com adresi ve @types/react paketi', []],
    ];
    for (const [text, expected] of mentions) {
        it(`görev metninde anılan dosyaları ekler: ${text}`, () => {
            const [task] = tasksFromLog(prompt(text));
            assert.deepEqual(task.steps, expected.map(target => ({ verb: 'mention', target })));
        });
    }

    it('ajan durunca görevi incelemeye alır ve yanıtı saklar', () => {
        const [task] = tasksFromLog([prompt('a'), stop('Düzelttim.')].join('\n'));
        assert.equal(task.status, 'review');
        assert.equal(task.reply, 'Düzelttim.');
    });

    it('yeni görevi en üste koyar', () => {
        const titles = tasksFromLog([prompt('ilk'), stop(), prompt('ikinci')].join('\n')).map(t => t.title);
        assert.deepEqual(titles, ['ikinci', 'ilk']);
    });

    it('olayları oturumuna göre eşler', () => {
        const tasks = tasksFromLog([prompt('a', 's1'), prompt('b', 's2'), tool('Edit', 'x.ts', 's1'), stop('ok', 's2')].join('\n'));
        const byTitle = Object.fromEntries(tasks.map(t => [t.title, t]));
        assert.equal(byTitle.a.status, 'running');
        assert.equal(byTitle.a.steps.length, 1);
        assert.equal(byTitle.b.status, 'review');
        assert.equal(byTitle.b.steps.length, 0);
    });

    it('durma olayı gelmeden yenisi gönderilirse eskisini kesildi sayar', () => {
        const [, old] = tasksFromLog([prompt('a'), prompt('b')].join('\n'));
        assert.equal(old.status, 'interrupted');
    });

    it('bozuk, yarım ve ilgisiz satırları atlar', () => {
        const log = ['{yarım', '', 'null', '42', line({ hook_event_name: 'Notification' }),
            tool('Edit', 'sahipsiz.ts'), prompt('a'), tool('Glob', 'x'), line({ hook_event_name: 'PostToolUse', session_id: 's1' })];
        const tasks = tasksFromLog(log.join('\r\n'));
        assert.equal(tasks.length, 1);
        assert.deepEqual(tasks[0].steps, []);
    });

    const send = (text: string, snapshot: string) =>
        line({ hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: text, snapshot });
    const wrote = (hash: string) =>
        line({ hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Edit', tool_input: { file_path: 'a.ts' }, file_hash: hash });

    it('görevin başlangıç ve bitiş görüntülerini ve ajanın son yazdığı özeti taşır', () => {
        const [task] = tasksFromLog([
            send('a', 'on'), wrote('h1'), wrote('h2'),
            line({ hook_event_name: 'Stop', session_id: 's1', snapshot: 'son' }),
        ].join('\n'));
        assert.equal(task.before, 'on');
        assert.equal(task.after, 'son');
        assert.equal(task.uncertain, undefined);
        assert.deepEqual(task.written, { 'a.ts': 'h2' });
    });

    it('yarıda kalan görevde sonraki görevin başlangıcını kesin olmayan bitiş sayar', () => {
        const [, old] = tasksFromLog([send('a', 'bir'), send('b', 'iki')].join('\n'));
        assert.equal(old.after, 'iki');
        assert.equal(old.uncertain, true);
    });

    it('görevin bitiş zamanını ve sonraki görevin başlangıcını verir', () => {
        const at = (minute: number, event: object) => line({ session_id: 's1', ...event }, `2026-01-01T10:0${minute}:00Z`);
        const [second, first] = tasksFromLog([
            at(0, { hook_event_name: 'UserPromptSubmit', prompt: 'a' }), at(1, { hook_event_name: 'Stop' }),
            at(2, { hook_event_name: 'UserPromptSubmit', prompt: 'b' }),
        ].join('\n'));
        assert.equal(first.endedAt, '2026-01-01T10:01:00Z');
        assert.equal(first.next, '2026-01-01T10:02:00Z');
        assert.deepEqual([second.endedAt, second.next], [undefined, undefined]);
    });

    it('boş görev metnini göreve çevirmez', () => {
        assert.deepEqual(tasksFromLog(prompt('   ')), []);
    });
});
