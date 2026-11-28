import { Message, Widget } from '@theia/core/lib/browser';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { PreferenceScope, PreferenceService } from '@theia/core/lib/common/preferences';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { AGENTS, Agent, installedAgents } from '../common/agents.js';
import { WRITERS } from '../common/commit-writer.js';
import { GitHub, Maintenance } from '../common/protocol.js';
import { matches, PatchwaySettings } from '../common/settings.js';
import { keyLabel, SHORTCUTS } from '../common/shortcuts.js';
import { customCommands, saveCustomCommands } from './custom-commands.js';
import { MessageWriter } from './message-writer.js';
import { SettingsStore } from './settings-store.js';
import { TestService } from './test-service.js';
import { DARK_THEME, LIGHT_THEME } from './theme.js';
import { rememberTheme } from './theme-choice.js';

type Section = 'look' | 'editor' | 'terminal' | 'agents' | 'git' | 'keys';

const SECTIONS: { id: Section; title: string; icon: string; note: string }[] = [
    { id: 'look', title: 'Görünüm', icon: 'symbol-color', note: 'Değişiklikler anında uygulanır.' },
    { id: 'editor', title: 'Editör', icon: 'edit', note: 'Aşağıdaki örnek, seçimlerinle birlikte değişir.' },
    { id: 'terminal', title: 'Terminal', icon: 'terminal', note: 'Ajan terminali ve alttaki PowerShell için.' },
    { id: 'agents', title: 'Ajanlar', icon: 'sparkle', note: 'Bu bilgisayarda bulunan ajanlar ve davranışları.' },
    { id: 'git', title: 'Git ve test', icon: 'git-branch', note: 'Test komutu bu projeye aittir.' },
    { id: 'keys', title: 'Kısayollar', icon: 'keyboard', note: 'Alt+Shift+Y bu listeyi her yerden açar.' },
];

/** Bu bilgisayarda bulunmayan yazı tipi seçeneklerde gösterilmez. */
const FONTS = ['Cascadia Code', 'JetBrains Mono', 'Consolas'];

interface Row {
    section: Section;
    /** Aynı karttaki satırlar. */
    group: string;
    title: string;
    note?: string;
    icon?: React.ReactNode;
    control: React.ReactNode;
}

/** Yazı tipi yoksa tarayıcı yedeğe düşer ve ölçü yedekle aynı çıkar. */
function installed(font: string): boolean {
    const context = document.createElement('canvas').getContext('2d')!;
    const width = (family: string) => {
        context.font = `40px ${family}`;
        return context.measureText('mmmmmiiiiilllll0O').width;
    };
    return ['monospace', 'serif'].some(fallback => width(`'${font}', ${fallback}`) !== width(fallback));
}

/** Patchway'in ayar ekranı. Ayrıntılı ayarlar Theia'nın kendi ekranında kalır. */
@injectable()
export class SettingsView extends ReactWidget {

    static readonly ID = 'patchway-settings';

    @inject(PreferenceService) protected readonly preferences: PreferenceService;
    @inject(SettingsStore) protected readonly store: SettingsStore;
    @inject(ThemeService) protected readonly themes: ThemeService;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(Maintenance) protected readonly maintenance: Maintenance;
    @inject(GitHub) protected readonly github: GitHub;
    @inject(TestService) protected readonly tests: TestService;
    @inject(MessageWriter) protected readonly writer: MessageWriter;

    protected section: Section = 'look';
    protected query = '';
    protected found: Record<string, string> = {};
    protected accounts: string[] | undefined | 'loading' = 'loading';
    protected command = '';
    protected testCommand: string | undefined;
    protected fonts = FONTS;
    /** Yazılması süren sayısal ayarlar. */
    protected readonly stepped = new Map<string, number>();

    @postConstruct()
    protected init(): void {
        this.id = SettingsView.ID;
        this.addClass('pw-settings');
        this.node.setAttribute('role', 'dialog');
        this.node.setAttribute('aria-label', 'Ayarlar');
        this.toDispose.push(this.preferences.onPreferenceChanged(() => this.update()));
        this.toDispose.push(this.store.onDidChange(() => this.update()));
        this.toDispose.push(this.themes.onDidColorThemeChange(() => this.update()));
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.node.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
            }
        });
    }

    toggle(): void {
        if (this.isAttached) {
            this.close();
        } else {
            Widget.attach(this, document.body);
            this.setShell(true);
            this.query = '';
            this.testCommand = undefined;
            this.fonts = FONTS.filter(installed);
            this.update();
            this.load();
        }
    }

    override close(): void {
        if (this.isAttached) {
            this.setShell(false);
            Widget.detach(this);
        }
    }

    /** Arkadaki ekran açıkken tıklanamaz ve odak alamaz. */
    protected setShell(covered: boolean): void {
        document.body.classList.toggle('pw-configuring', covered);
        const shell = document.getElementById('theia-app-shell');
        if (shell) {
            shell.inert = covered;
        }
    }

    protected override onAfterAttach(message: Message): void {
        super.onAfterAttach(message);
        window.requestAnimationFrame(() => this.node.querySelector<HTMLInputElement>('input[type="search"]')?.focus());
    }

    protected async load(): Promise<void> {
        await this.act(async () => {
            this.found = installedAgents(await this.maintenance.commands(AGENTS.flatMap(agent => agent.commands)));
        });
        this.update();
        this.accounts = await this.github.accounts().catch(() => undefined);
        this.update();
    }

    protected async act(run: () => unknown): Promise<void> {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    }

    protected read<T>(key: string, fallback: T): T {
        return this.preferences.get<T>(key) ?? fallback;
    }

    protected write(key: string, value: unknown): void {
        this.act(() => this.preferences.set(key, value, PreferenceScope.User));
    }

    // ---- Denetimler ----

    protected toggleControl(label: string, on: boolean, change: (on: boolean) => void): React.ReactNode {
        return <button className="pw-switch" role="switch" aria-checked={on} aria-label={label} onClick={() => change(!on)}><i /></button>;
    }

    protected choice<T extends string | number | boolean>(label: string, options: [T, string][], value: T | undefined, change: (value: T) => void): React.ReactNode {
        return <div className="pw-segment" role="radiogroup" aria-label={label}>
            {options.map(([option, text]) => <button key={text} role="radio" aria-checked={option === value} onClick={() => change(option)}>{text}</button>)}
        </div>;
    }

    /** Henüz yazılmamış basışlar dahil güncel değer. */
    protected number(key: string, fallback: number): number {
        return this.stepped.get(key) ?? this.read<number>(key, fallback);
    }

    protected stepper(label: string, key: string, fallback: number): React.ReactNode {
        const value = this.number(key, fallback);
        // Ayar sonradan yazılır; art arda basışlar henüz yazılmamış değerin üstüne eklenir.
        const step = (by: number) => {
            const next = Math.min(32, Math.max(8, this.number(key, fallback) + by));
            this.stepped.set(key, next);
            this.update();
            this.act(async () => {
                await this.preferences.set(key, next, PreferenceScope.User);
                if (this.stepped.get(key) === next) {
                    this.stepped.delete(key);
                    this.update();
                }
            });
        };
        return <div className="pw-step" role="group" aria-label={label}>
            <button aria-label={`${label}: azalt`} onClick={() => step(-1)}>−</button>
            <output aria-live="polite">{value}</output>
            <button aria-label={`${label}: artır`} onClick={() => step(1)}>+</button>
        </div>;
    }

    // ---- Satırlar ----

    protected rows(): Row[] {
        const settings = this.store.value;
        const set = (change: Partial<PatchwaySettings>) => this.store.set(change);
        const family = this.read<string>('editor.fontFamily', '');
        return [
            { section: 'look', group: 'look', title: 'Windows temasını izle', note: 'Sistem açık veya koyuya geçince Patchway da geçer', control:
                this.toggleControl('Windows temasını izle', settings.followSystem, followSystem => set({ followSystem })) },
            { section: 'look', group: 'look', title: 'Arka plan renkleri', note: 'Cam panellerin arkasındaki renk geçişi', control:
                this.choice('Arka plan renkleri', [['full', 'Canlı'], ['soft', 'Sakin'], ['off', 'Kapalı']], settings.sky, sky => set({ sky })) },

            { section: 'editor', group: 'editor', title: 'Editör yazı boyutu', control: this.stepper('Editör yazı boyutu', 'editor.fontSize', 14) },
            { section: 'editor', group: 'editor', title: 'Yazı tipi', control: this.choice('Yazı tipi',
                this.fonts.map(font => [font, font.replace(/ (Code|Mono)$/, '')]), this.fonts.find(font => family.replace(/['"]/g, '').startsWith(font)),
                font => this.write('editor.fontFamily', `'${font}', Consolas, monospace`)) },
            { section: 'editor', group: 'editor', title: 'Sekme genişliği', note: 'Dosyanın kendi girintisi algılanırsa o kullanılır', control:
                this.choice('Sekme genişliği', [[2, '2'], [4, '4'], [8, '8']], this.read('editor.tabSize', 4), size => this.write('editor.tabSize', size)) },
            { section: 'editor', group: 'editor', title: 'Uzun satırları kaydır', note: 'Satırlar pencere genişliğinde alta geçer', control:
                this.toggleControl('Uzun satırları kaydır', this.read('editor.wordWrap', 'off') !== 'off', on => this.write('editor.wordWrap', on ? 'on' : 'off')) },
            { section: 'editor', group: 'editor', title: 'Otomatik kaydet', note: 'Yazmayı bırakınca dosya kendiliğinden kaydedilir', control:
                this.toggleControl('Otomatik kaydet', this.read('files.autoSave', 'off') !== 'off', on => this.write('files.autoSave', on ? 'afterDelay' : 'off')) },

            { section: 'terminal', group: 'terminal', title: 'Terminal yazı boyutu', control: this.stepper('Terminal yazı boyutu', 'terminal.integrated.fontSize', 13) },
            { section: 'terminal', group: 'terminal', title: 'İmleç', control: this.choice('İmleç', [['block', 'Blok'], ['line', 'Çizgi'], ['underline', 'Alt çizgi']],
                this.read('terminal.integrated.cursorStyle', 'block'), style => this.write('terminal.integrated.cursorStyle', style)) },
            { section: 'terminal', group: 'terminal', title: 'Kısa istem', note: 'Uzun yol yerine yalnızca klasör adı; yeni açılan terminallerde', control:
                this.toggleControl('Kısa istem', settings.shortPrompt, shortPrompt => set({ shortPrompt })) },

            ...this.agentRows(settings, set),

            { section: 'git', group: 'github', title: 'GitHub hesabı', note: 'Kimliği Git saklar; Patchway parola veya anahtar tutmaz', control: this.account() },
            { section: 'git', group: 'github', title: 'Yeni depo görünürlüğü', control: this.choice('Yeni depo görünürlüğü',
                [[true, 'Gizli'], [false, 'Herkese açık']], settings.privateRepo, privateRepo => set({ privateRepo })) },
            { section: 'git', group: 'test', title: 'Test komutu', note: 'Alttaki çalıştır düğmesi ve görevlerin önce / sonra sonucu', control: this.testControl() },
        ];
    }

    protected agentRows(settings: PatchwaySettings, set: (change: Partial<PatchwaySettings>) => void): Row[] {
        const ready = AGENTS.filter(agent => this.found[agent.id]);
        const writers = ready.filter(agent => WRITERS[agent.id]);
        const selected = this.writer.selected?.choice;
        const current = settings.askWriter || !selected ? 'ask' : 'agent' in selected ? selected.agent : 'custom';
        const options: [string, string][] = writers.map(agent => [agent.id, agent.name.replace(/ (Code|CLI)$/, '')]);
        if (current === 'custom') {
            options.push(['custom', this.writer.selected!.name]);
        }
        options.push(['ask', 'Her seferinde sor']);
        const visible = (agent: Agent) => !settings.hiddenAgents.includes(agent.id);
        return [
            ...ready.map((agent): Row => ({
                section: 'agents', group: 'Ajan listesinde göster', title: agent.name,
                note: `${this.found[agent.id]}${WRITERS[agent.id] ? ', commit mesajı yazabilir' : ''}`,
                icon: agent.monogram ? <i className="pw-monogram">{agent.name[0]}</i> : <i className={`pw-logo pw-logo-${agent.id}`} aria-hidden="true" />,
                control: this.toggleControl(`${agent.name} listede görünsün`, visible(agent), on => set({
                    hiddenAgents: on ? settings.hiddenAgents.filter(id => id !== agent.id) : [...settings.hiddenAgents, agent.id],
                })),
            })),
            { section: 'agents', group: 'behaviour', title: 'Commit mesajını yazan', note: '“Ajanla yaz” düğmesinin kullandığı', control:
                this.choice('Commit mesajını yazan', options, current, id => {
                    if (id !== 'ask' && id !== 'custom') {
                        this.writer.select({ choice: { agent: id }, name: AGENTS.find(agent => agent.id === id)!.name });
                    }
                    set({ askWriter: id === 'ask' });
                }) },
            { section: 'agents', group: 'behaviour', title: 'Durunca bildir', note: 'Bakmadığın bir ajan uzun bir işi bitirince', control:
                this.toggleControl('Durunca bildir', settings.notifyIdle, notifyIdle => set({ notifyIdle })) },
            ...customCommands().map((command): Row => ({
                section: 'agents', group: 'Kendi komutların', title: command,
                control: <button className="pw-quiet" onClick={() => {
                    saveCustomCommands(customCommands().filter(other => other !== command));
                    this.update();
                }}>Kaldır</button>,
            })),
            { section: 'agents', group: 'Kendi komutların', title: 'Özel komut ekle', note: 'Ajan listesinde görünür; Enter ile ekle', control:
                <input className="pw-text" aria-label="Özel komut" placeholder="ör. aider --model sonnet" value={this.command}
                    onChange={event => { this.command = event.target.value; this.update(); }}
                    onKeyDown={event => {
                        if (event.key === 'Enter' && this.command.trim()) {
                            saveCustomCommands([...new Set([...customCommands(), this.command.trim()])]);
                            this.command = '';
                            this.update();
                        }
                    }} /> },
        ];
    }

    protected account(): React.ReactNode {
        const accounts = this.accounts;
        if (accounts === 'loading') {
            return <span className="pw-muted">Kontrol ediliyor…</span>;
        }
        if (!accounts) {
            return <span className="pw-muted">Git Credential Manager bulunamadı</span>;
        }
        return <span className="pw-account">
            {accounts.length > 0 && <React.Fragment><i aria-hidden="true" />{accounts.join(', ')}</React.Fragment>}
            <button className="pw-quiet" onClick={() => this.act(async () => {
                await this.github.login();
                this.accounts = await this.github.accounts();
                this.update();
            })}>{accounts.length ? 'Başka hesap ekle' : 'GitHub ile giriş yap'}</button>
        </span>;
    }

    protected testControl(): React.ReactNode {
        if (!this.tests.ready) {
            return <span className="pw-muted">Önce bir proje aç</span>;
        }
        const value = this.testCommand ?? this.tests.command;
        const save = () => this.act(async () => {
            if (this.testCommand !== undefined) {
                await this.tests.save(this.testCommand.trim());
                this.testCommand = undefined;
                this.update();
            }
        });
        return <input className="pw-text" aria-label="Test komutu" placeholder="ör. npm test" value={value}
            onChange={event => { this.testCommand = event.target.value; this.update(); }}
            onBlur={save} onKeyDown={event => event.key === 'Enter' && save()} />;
    }

    // ---- Çizim ----

    protected render(): React.ReactNode {
        const query = this.query.trim();
        const section = SECTIONS.find(candidate => candidate.id === this.section)!;
        const rows = this.rows().filter(row => query ? matches(query, row.title, row.note ?? '') : row.section === this.section);
        const keys = SHORTCUTS.filter(shortcut => query ? matches(query, shortcut.label, keyLabel(shortcut.key)) : this.section === 'keys');
        const groups = [...new Set(rows.map(row => row.group))];
        return <div className="pw-settings-sheet">
            <nav aria-label="Ayar bölümleri">
                <label className="pw-find">
                    <span className="codicon codicon-search" aria-hidden="true" />
                    <input type="search" placeholder="Ayar ara" aria-label="Ayar ara" value={this.query}
                        onChange={event => { this.query = event.target.value; this.update(); }} />
                </label>
                {SECTIONS.map(item => <button key={item.id} aria-current={!query && item.id === this.section}
                    onClick={() => { this.section = item.id; this.query = ''; this.update(); }}>
                    <span className={`codicon codicon-${item.icon}`} aria-hidden="true" />{item.title}
                </button>)}
                <button className="pw-advanced" onClick={() => { this.close(); this.commands.executeCommand('preferences:open'); }}>
                    Tüm ayarlar (gelişmiş)
                </button>
            </nav>
            <div className="pw-settings-body">
                <header>
                    <div>
                        <h1>{query ? 'Arama sonuçları' : section.title}</h1>
                        {!query && <p>{section.note}</p>}
                    </div>
                    <button title="Kapat (Esc)" aria-label="Ayarları kapat" onClick={() => this.close()}>
                        <span className="codicon codicon-close" aria-hidden="true" />
                    </button>
                </header>
                <div className="pw-settings-scroll">
                    {!query && this.section === 'look' && this.renderThemes()}
                    {!query && this.section === 'editor' && this.renderCode()}
                    {!query && this.section === 'terminal' && this.renderShell()}
                    {groups.map(group => <section key={group} className="pw-card-list">
                        {/^[A-ZÇĞİÖŞÜ]/.test(group) && <h2>{group}</h2>}
                        {rows.filter(row => row.group === group).map(row => <div key={row.title} className="pw-setting">
                            {row.icon}
                            <div><b>{row.title}</b>{row.note && <small>{row.note}</small>}</div>
                            {row.control}
                        </div>)}
                    </section>)}
                    {[...new Set(keys.map(key => key.group))].map(group => <section key={group} className="pw-card-list">
                        <h2>{group}</h2>
                        {keys.filter(key => key.group === group).map(key => <div key={key.id} className="pw-setting">
                            <div><span>{key.label}</span></div>
                            <span>{keyLabel(key.key).split('+').map(part => <kbd key={part}>{part}</kbd>)}</span>
                        </div>)}
                    </section>)}
                    {query && !rows.length && !keys.length && <p className="pw-none">Aramaya uyan ayar yok.</p>}
                </div>
            </div>
        </div>;
    }

    protected renderThemes(): React.ReactNode {
        const light = this.themes.getCurrentTheme().type === 'light';
        return <div className="pw-themes" role="radiogroup" aria-label="Tema">
            {([[DARK_THEME.id, 'Koyu', !light], [LIGHT_THEME.id, 'Açık', light]] as const).map(([id, name, active]) =>
                <button key={id} role="radio" aria-checked={active} data-theme-card={name === 'Koyu' ? 'dark' : 'light'}
                    onClick={() => {
                        // Elle seçim, sistemi izlemeyi kapatır.
                        this.store.set({ followSystem: false });
                        rememberTheme(id);
                        this.themes.setCurrentTheme(id, false);
                        this.write('workbench.colorTheme', id);
                    }}>
                    <figure aria-hidden="true"><i /><i /><i /><i /></figure>
                    <span><span className={`codicon codicon-${active ? 'pass-filled' : 'circle-large-outline'}`} aria-hidden="true" />{name}</span>
                </button>)}
        </div>;
    }

    protected renderCode(): React.ReactNode {
        const indent = ' '.repeat(this.read('editor.tabSize', 4));
        const style: React.CSSProperties = {
            fontFamily: this.read('editor.fontFamily', 'monospace'), fontSize: this.number('editor.fontSize', 14),
            whiteSpace: this.read('editor.wordWrap', 'off') === 'off' ? 'pre' : 'pre-wrap',
        };
        return <pre className="pw-preview" style={style} aria-label="Editör örneği">
            <i>export function</i> <b>toplam</b>(sepet) {'{\n'}
            {indent}<i>const</i> ara = sepet.<b>reduce</b>((t, u) =&gt; t + u.fiyat * u.adet, <u>0</u>);{'\n'}
            {indent}<i>return</i> Math.<b>max</b>(ara - <b>indirim</b>(ara), <u>0</u>); <s>// eksiye düşmez</s>{'\n'}
            {'}'}
        </pre>;
    }

    protected renderShell(): React.ReactNode {
        const style: React.CSSProperties = {
            fontFamily: this.read('terminal.integrated.fontFamily', 'monospace'), fontSize: this.number('terminal.integrated.fontSize', 13),
        };
        const prompt = this.store.value.shortPrompt ? 'sepet ›' : 'PS C:\\projeler\\sepet>';
        return <pre className="pw-preview" style={style} aria-label="Terminal örneği">
            {prompt} npm test{'\n'}<s>✔</s> toplam indirimi uygular{'\n'}
            {prompt} <span className="pw-cursor" data-cursor={this.read('terminal.integrated.cursorStyle', 'block')} />
        </pre>;
    }
}
