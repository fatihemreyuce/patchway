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
import { Language, LANGUAGE_KEY, translate, tr } from '../common/i18n.js';
import { PLATFORM } from '../common/platform.js';
import { Saveable } from '@theia/core/lib/browser';
import { WindowService } from '@theia/core/lib/browser/window/window-service';
import { EditorManager } from '@theia/editor/lib/browser';
import { confirm } from './dialogs.js';
import { LanguagePicker } from './language-view.js';
import { closeOtherSheets } from './sheet.js';

type Section = 'look' | 'editor' | 'terminal' | 'agents' | 'git' | 'lang' | 'keys';

const SECTIONS: { id: Section; title: string; icon: string; note: string }[] = [
    { id: 'look', title: tr('Görünüm'), icon: 'symbol-color', note: tr('Değişiklikler anında uygulanır.') },
    { id: 'editor', title: tr('Editör'), icon: 'edit', note: tr('Aşağıdaki örnek, seçimlerinle birlikte değişir.') },
    { id: 'terminal', title: tr('Terminal'), icon: 'terminal', note: PLATFORM === 'windows' ? tr('Ajan terminali ve alttaki PowerShell için.') : tr('Ajan terminali ve alttaki terminal için.') },
    { id: 'agents', title: tr('Ajanlar'), icon: 'sparkle', note: tr('Bu bilgisayarda bulunan ajanlar ve davranışları.') },
    { id: 'git', title: tr('Git ve test'), icon: 'git-branch', note: tr('Test komutu bu projeye aittir.') },
    { id: 'lang', title: tr('Dil'), icon: 'globe', note: tr('Menüler, paneller ve pencereler bu dilde görünür.') },
    { id: 'keys', title: tr('Kısayollar'), icon: 'keyboard', note: tr('Alt+Shift+Y bu listeyi her yerden açar.') },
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
    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(WindowService) protected readonly windows: WindowService;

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
        this.node.setAttribute('aria-label', tr('Ayarlar'));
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
            closeOtherSheets(this);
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
            <button aria-label={tr('{0}: azalt', label)} onClick={() => step(-1)}>−</button>
            <output aria-live="polite">{value}</output>
            <button aria-label={tr('{0}: artır', label)} onClick={() => step(1)}>+</button>
        </div>;
    }

    // ---- Satırlar ----

    protected rows(): Row[] {
        const settings = this.store.value;
        const set = (change: Partial<PatchwaySettings>) => this.store.set(change);
        const family = this.read<string>('editor.fontFamily', '');
        return [
            { section: 'look', group: 'look', title: tr('Sistem temasını izle'), note: tr('Sistem açık veya koyuya geçince Patchway da geçer'), control:
                this.toggleControl(tr('Sistem temasını izle'), settings.followSystem, followSystem => set({ followSystem })) },
            { section: 'look', group: 'look', title: tr('Arka plan renkleri'), note: tr('Cam panellerin arkasındaki renk geçişi'), control:
                this.choice(tr('Arka plan renkleri'), [['full', tr('Canlı')], ['soft', tr('Sakin')], ['off', tr('Kapalı')]], settings.sky, sky => set({ sky })) },

            { section: 'editor', group: 'editor', title: tr('Editör yazı boyutu'), control: this.stepper(tr('Editör yazı boyutu'), 'editor.fontSize', 14) },
            { section: 'editor', group: 'editor', title: tr('Yazı tipi'), control: this.choice(tr('Yazı tipi'),
                this.fonts.map(font => [font, font.replace(/ (Code|Mono)$/, '')]), this.fonts.find(font => family.replace(/['"]/g, '').startsWith(font)),
                font => this.write('editor.fontFamily', `'${font}', Consolas, monospace`)) },
            { section: 'editor', group: 'editor', title: tr('Sekme genişliği'), note: tr('Dosyanın kendi girintisi algılanırsa o kullanılır'), control:
                this.choice(tr('Sekme genişliği'), [[2, '2'], [4, '4'], [8, '8']], this.read('editor.tabSize', 4), size => this.write('editor.tabSize', size)) },
            { section: 'editor', group: 'editor', title: tr('Uzun satırları kaydır'), note: tr('Satırlar pencere genişliğinde alta geçer'), control:
                this.toggleControl(tr('Uzun satırları kaydır'), this.read('editor.wordWrap', 'off') !== 'off', on => this.write('editor.wordWrap', on ? 'on' : 'off')) },
            { section: 'editor', group: 'editor', title: tr('Otomatik kaydet'), note: tr('Yazmayı bırakınca dosya kendiliğinden kaydedilir'), control:
                this.toggleControl(tr('Otomatik kaydet'), this.read('files.autoSave', 'off') !== 'off', on => this.write('files.autoSave', on ? 'afterDelay' : 'off')) },

            { section: 'terminal', group: 'terminal', title: tr('Terminal yazı boyutu'), control: this.stepper(tr('Terminal yazı boyutu'), 'terminal.integrated.fontSize', 13) },
            { section: 'terminal', group: 'terminal', title: tr('İmleç'), control: this.choice(tr('İmleç'), [['block', tr('Blok')], ['line', tr('Çizgi')], ['underline', tr('Alt çizgi')]],
                this.read('terminal.integrated.cursorStyle', 'block'), style => this.write('terminal.integrated.cursorStyle', style)) },
            // Kısa istem yalnızca PowerShell'e uygulanır.
            ...(PLATFORM !== 'windows' ? [] : [{ section: 'terminal', group: 'terminal', title: tr('Kısa istem'), note: tr('Uzun yol yerine yalnızca klasör adı; yeni açılan terminallerde'), control:
                    this.toggleControl(tr('Kısa istem'), settings.shortPrompt, shortPrompt => set({ shortPrompt })) } satisfies Row]),

            ...this.agentRows(settings, set),

            { section: 'git', group: 'github', title: tr('GitHub hesabı'), note: tr('Kimliği Git saklar; Patchway parola veya anahtar tutmaz'), control: this.account() },
            { section: 'git', group: 'github', title: tr('Yeni depo görünürlüğü'), control: this.choice(tr('Yeni depo görünürlüğü'),
                [[true, tr('Gizli')], [false, tr('Herkese açık')]], settings.privateRepo, privateRepo => set({ privateRepo })) },
            { section: 'git', group: 'test', title: tr('Test komutu'), note: tr('Alttaki çalıştır düğmesi ve görevlerin önce / sonra sonucu'), control: this.testControl() },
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
        options.push(['ask', tr('Her seferinde sor')]);
        const visible = (agent: Agent) => !settings.hiddenAgents.includes(agent.id);
        return [
            ...ready.map((agent): Row => ({
                section: 'agents', group: tr('Ajan listesinde göster'), title: agent.name,
                note: `${this.found[agent.id]}${WRITERS[agent.id] ? tr(', commit mesajı yazabilir') : ''}`,
                icon: agent.monogram ? <i className="pw-monogram">{agent.name[0]}</i> : <i className={`pw-logo pw-logo-${agent.id}`} aria-hidden="true" />,
                control: this.toggleControl(tr('{0} listede görünsün', agent.name), visible(agent), on => set({
                    hiddenAgents: on ? settings.hiddenAgents.filter(id => id !== agent.id) : [...settings.hiddenAgents, agent.id],
                })),
            })),
            { section: 'agents', group: 'behaviour', title: tr('Commit mesajını yazan'), note: tr('“Ajanla yaz” düğmesinin kullandığı'), control:
                this.choice(tr('Commit mesajını yazan'), options, current, id => {
                    if (id !== 'ask' && id !== 'custom') {
                        this.writer.select({ choice: { agent: id }, name: AGENTS.find(agent => agent.id === id)!.name });
                    }
                    set({ askWriter: id === 'ask' });
                }) },
            { section: 'agents', group: 'behaviour', title: tr('Komut bekçisi'), note: tr('Riskli komut ve dosya yazmalarında sorar veya engeller'),
                control: <button className="theia-button secondary" onClick={() => { this.close(); this.commands.executeCommand('patchway.guard.open'); }}>{tr('Kuralları aç')}</button> },
            { section: 'agents', group: 'behaviour', title: tr('Görsel fark sayfaları'), note: tr('Görev başında ve sonunda görüntüsü alınan yerel sayfalar'),
                control: <button className="theia-button secondary" onClick={() => { this.close(); this.commands.executeCommand('patchway.shots.setup'); }}>{tr('Sayfaları seç')}</button> },
            { section: 'agents', group: 'behaviour', title: tr('Durunca bildir'), note: tr('Bakmadığın bir ajan uzun bir işi bitirince'), control:
                this.toggleControl(tr('Durunca bildir'), settings.notifyIdle, notifyIdle => set({ notifyIdle })) },
            ...customCommands().map((command): Row => ({
                section: 'agents', group: tr('Kendi komutların'), title: command,
                control: <button className="pw-quiet" onClick={() => {
                    saveCustomCommands(customCommands().filter(other => other !== command));
                    this.update();
                }}>{tr('Kaldır')}</button>,
            })),
            { section: 'agents', group: tr('Kendi komutların'), title: tr('Özel komut ekle'), note: tr('Ajan listesinde görünür; Enter ile ekle'), control:
                <input className="pw-text" aria-label={tr('Özel komut')} placeholder={tr('ör. aider --model sonnet')} value={this.command}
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
            return <span className="pw-muted">{tr('Kontrol ediliyor…')}</span>;
        }
        if (!accounts) {
            return <span className="pw-muted">{tr('Git Credential Manager bulunamadı')}</span>;
        }
        return <span className="pw-account">
            {accounts.length > 0 && <React.Fragment><i aria-hidden="true" />{accounts.join(', ')}</React.Fragment>}
            <button className="pw-quiet" onClick={() => this.act(async () => {
                await this.github.login();
                this.accounts = await this.github.accounts();
                this.update();
            })}>{accounts.length ? tr('Başka hesap ekle') : tr('GitHub ile giriş yap')}</button>
        </span>;
    }

    protected testControl(): React.ReactNode {
        if (!this.tests.ready) {
            return <span className="pw-muted">{tr('Önce bir proje aç')}</span>;
        }
        const value = this.testCommand ?? this.tests.command;
        const save = () => this.act(async () => {
            if (this.testCommand !== undefined) {
                await this.tests.save(this.testCommand.trim());
                this.testCommand = undefined;
                this.update();
            }
        });
        return <input className="pw-text" aria-label={tr('Test komutu')} placeholder={tr('ör. npm test')} value={value}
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
            <nav aria-label={tr('Ayar bölümleri')}>
                <label className="pw-find">
                    <span className="codicon codicon-search" aria-hidden="true" />
                    <input type="search" placeholder={tr('Ayar ara')} aria-label={tr('Ayar ara')} value={this.query}
                        onChange={event => { this.query = event.target.value; this.update(); }} />
                </label>
                {SECTIONS.map(item => <button key={item.id} aria-current={!query && item.id === this.section}
                    onClick={() => { this.section = item.id; this.query = ''; this.update(); }}>
                    <span className={`codicon codicon-${item.icon}`} aria-hidden="true" />{item.title}
                </button>)}
                <button className="pw-advanced" onClick={() => { this.close(); this.commands.executeCommand('preferences:open'); }}>
                    {tr('Tüm ayarlar (gelişmiş)')}
                </button>
            </nav>
            <div className="pw-settings-body">
                <header>
                    <div>
                        <h1>{query ? tr('Arama sonuçları') : section.title}</h1>
                        {!query && <p>{section.note}</p>}
                    </div>
                    <button title={tr('Kapat (Esc)')} aria-label={tr('Ayarları kapat')} onClick={() => this.close()}>
                        <span className="codicon codicon-close" aria-hidden="true" />
                    </button>
                </header>
                <div className="pw-settings-scroll">
                    {!query && this.section === 'look' && this.renderThemes()}
                    {!query && this.section === 'editor' && this.renderCode()}
                    {!query && this.section === 'terminal' && this.renderShell()}
                    {!query && this.section === 'lang' && <LanguagePicker apply={language => this.useLanguage(language)} />}
                    {groups.map(group => <section key={group} className="pw-card-list">
                        {!/^[a-z]+$/.test(group) && <h2>{group}</h2>}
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
                    {query && !rows.length && !keys.length && <p className="pw-none">{tr('Aramaya uyan ayar yok.')}</p>}
                </div>
            </div>
        </div>;
    }

    /** Pencere yeniden yüklenince yeni dil bütün parçalarda geçerli olur. */
    protected async useLanguage(language: Language): Promise<string | undefined> {
        // Uyarı seçim ekranında gösterilir; bildirimler ayar penceresinin altında kalır.
        if (this.editors.all.some(widget => Saveable.isDirty(widget))) {
            return tr('Önce kaydedilmemiş dosyalarını kaydet.');
        }
        const confirmed = await confirm({
            tone: 'info', icon: 'globe', title: translate(language.id, 'Dil değiştirilsin mi?'),
            facts: [{ icon: 'terminal', title: translate(language.id, 'Açık ajan ve terminal oturumları kapanır.') }],
            cancel: translate(language.id, 'Vazgeç'), ok: translate(language.id, 'Yeniden yükle'), okIcon: 'refresh',
        });
        if (confirmed) {
            window.localStorage.setItem(LANGUAGE_KEY, language.id);
            // Düz location.reload Electron penceresinde tamamlanmaz; Theia'nın yolu kullanılır.
            this.windows.reload();
        }
        return undefined;
    }

    protected renderThemes(): React.ReactNode {
        const light = this.themes.getCurrentTheme().type === 'light';
        return <div className="pw-themes" role="radiogroup" aria-label={tr('Tema')}>
            {([[DARK_THEME.id, tr('Koyu'), !light], [LIGHT_THEME.id, tr('Açık'), light]] as const).map(([id, name, active]) =>
                <button key={id} role="radio" aria-checked={active} data-theme-card={id === DARK_THEME.id ? 'dark' : 'light'}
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
        return <pre className="pw-preview" style={style} aria-label={tr('Terminal örneği')}>
            {prompt} npm test{'\n'}<s>✔</s> toplam indirimi uygular{'\n'}
            {prompt} <span className="pw-cursor" data-cursor={this.read('terminal.integrated.cursorStyle', 'block')} />
        </pre>;
    }
}
