import { OpenerService, open } from '@theia/core/lib/browser';
import URI from '@theia/core/lib/common/uri';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { ruleName, SecretFinding, secretsPrompt } from '../common/secrets.js';
import { tr } from '../common/i18n.js';
import { confirm } from './dialogs.js';
import { SendToAgent } from './send-to-agent.js';
import { Sheet } from './sheet.js';

const IGNORED = 'patchway.secrets.ignored';

/** Commit'ten önce bulunan olası sırlar. Karar çıkmadan ekran kapanırsa commit yapılmaz. */
@injectable()
export class SecretsView extends Sheet {

    static readonly ID = 'patchway-secrets';

    @inject(SendToAgent) protected readonly agent: SendToAgent;
    @inject(OpenerService) protected readonly opener: OpenerService;

    protected root = '';
    protected found: SecretFinding[] = [];
    protected decide: ((proceed: boolean) => void) | undefined;

    @postConstruct()
    protected init(): void {
        this.setUp(SecretsView.ID, tr('Sır taraması'));
    }

    protected ignored(): string[] {
        try {
            const saved = JSON.parse(window.localStorage.getItem(IGNORED) ?? '{}')[this.root];
            return Array.isArray(saved) ? saved : [];
        } catch {
            return [];
        }
    }

    protected ignore(finding: SecretFinding): void {
        let all: Record<string, string[]> = {};
        try {
            all = JSON.parse(window.localStorage.getItem(IGNORED) ?? '{}') ?? {};
        } catch {
            // Bozuk kayıt yenisiyle değiştirilir.
        }
        all[this.root] = [...new Set([...this.ignored(), finding.mark])];
        window.localStorage.setItem(IGNORED, JSON.stringify(all));
        this.found = this.found.filter(other => other.mark !== finding.mark);
        this.update();
    }

    /** Uyarılacak bulgu yoksa hemen onaylar; varsa kullanıcının kararını bekler. */
    review(root: string, findings: SecretFinding[]): Promise<boolean> {
        this.finish(false);
        this.root = root;
        const ignored = new Set(this.ignored());
        this.found = findings.filter(finding => !ignored.has(finding.mark));
        if (!this.found.length) {
            return Promise.resolve(true);
        }
        return new Promise(resolve => {
            this.decide = resolve;
            this.present();
        });
    }

    protected finish(proceed: boolean): void {
        const decide = this.decide;
        this.decide = undefined;
        decide?.(proceed);
        super.close();
    }

    override close(): void {
        this.finish(false);
    }

    protected async anyway(): Promise<void> {
        const ok = await confirm({
            tone: 'danger', icon: 'warning', title: tr('Sırla birlikte commit edilsin mi?'),
            lead: tr('Gönderilen bir anahtar sonradan silinse de geçmişte kalır. Anahtarı yenilemen gerekir.'),
            ok: tr('Yine de commit et'), cancel: tr('Geri dön'),
        });
        if (ok) {
            this.finish(true);
        } else {
            window.setTimeout(() => this.node.querySelector<HTMLElement>('[data-focus]')?.focus(), 50);
        }
    }

    protected async goTo(finding: SecretFinding): Promise<void> {
        this.finish(false);
        const position = { line: finding.line - 1, character: 0 };
        await open(this.opener, URI.fromFilePath(`${this.root}/${finding.path}`), { selection: { start: position, end: position } });
    }

    protected render(): React.ReactNode {
        const count = this.found.length;
        const title = count ? tr('Commit’ten önce: {0} olası sır', count) : tr('Uyarı kalmadı');
        const note = count ? tr('Tarama bu bilgisayarda yapılır; değerler gönderilmez ve gizlenerek gösterilir.') : tr('“Sır değil” dediklerin bu projede hatırlanır.');
        return this.frame(title, note, undefined, <div className="pw-secrets">
            <ul>{this.found.map(finding => <li key={`${finding.mark}:${finding.line}`}>
                <em data-certain={finding.certain}>{finding.certain ? tr('Kesin') : tr('Olası')}</em>
                <div><b>{ruleName(finding.rule)}</b><small>{finding.path}:{finding.line} · <code>{finding.masked}</code></small></div>
                <button className="theia-button secondary" onClick={() => this.goTo(finding)}>{tr('Satıra git')}</button>
                <button className="pw-quiet-button" onClick={() => this.ignore(finding)}>{tr('Sır değil')}</button>
            </li>)}</ul>
            <footer>
                {!!count && <button className="pw-quiet-button" onClick={() => this.anyway()}>{tr('Yine de commit et')}</button>}
                <span />
                <button className="theia-button secondary" onClick={() => this.close()}>{tr('Vazgeç')}</button>
                {count ? <button className="pw-go-button" onClick={() => {
                    const text = secretsPrompt(this.found);
                    this.finish(false);
                    this.agent.text(text);
                }}><span className="codicon codicon-sparkle" aria-hidden="true" />{tr('Ajana düzelttir')}</button>
                    : <button className="pw-go-button" onClick={() => this.finish(true)}>{tr('Commit et')}</button>}
            </footer>
            <p>{tr('Tarama her sırrı bulamayabilir.')}</p>
        </div>);
    }
}
