import { ThemeService } from '@theia/core/lib/browser/theming';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { CommandService } from '@theia/core/lib/common/command';
import { MessageService } from '@theia/core/lib/common/message-service';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { TestService } from './test-service.js';
import { TestResult } from './test-view.js';

export const TOGGLE_THEME = { id: 'patchway.theme.toggle', category: 'Patchway', label: 'Koyu / açık temayı değiştir' };

/** Başlık çubuğundaki çalıştırma alanı: test komutu, son sonuç ve tema düğmesi. */
@injectable()
export class RunBar extends ReactWidget {

    static readonly ID = 'patchway-run';

    @inject(TestService) protected readonly tests: TestService;
    @inject(MessageService) protected readonly messages: MessageService;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(ThemeService) protected readonly themes: ThemeService;

    @postConstruct()
    protected init(): void {
        this.id = RunBar.ID;
        this.addClass('pw-runbar');
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.toDispose.push(this.themes.onDidColorThemeChange(() => this.update()));
        this.update();
    }

    protected act = async (run: () => Promise<unknown>): Promise<void> => {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    };

    protected renderTheme(): React.ReactNode {
        const light = this.themes.getCurrentTheme().type === 'light';
        const option = (label: string, active: boolean, icon: React.ReactNode) =>
            <button aria-pressed={active} title={`${label} tema`}
                onClick={() => active || this.commands.executeCommand(TOGGLE_THEME.id)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>{label}
            </button>;
        return <div className="pw-theme" role="group" aria-label="Tema">
            {option('Açık', light, <React.Fragment>
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </React.Fragment>)}
            {option('Koyu', !light, <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />)}
        </div>;
    }

    protected render(): React.ReactNode {
        const { command, running, runs, ready } = this.tests;
        return <React.Fragment>
            {ready && (command
                ? <React.Fragment>
                    <button className="pw-command" title="Test komutunu değiştir" onClick={() => this.act(() => this.tests.configure())}>
                        <code>{command}</code>
                    </button>
                    {running
                        ? <span className="pw-running" role="status">Test çalışıyor…</span>
                        : <TestResult run={runs.at(-1)} label="Son" />}
                    {running
                        ? <button className="pw-icon-button" title="İptal et" aria-label="İptal et" onClick={() => this.tests.cancel()}>
                            <span className="codicon codicon-debug-stop" aria-hidden="true" />
                        </button>
                        : <button className="pw-icon-button pw-go" title="Testi çalıştır" aria-label="Testi çalıştır"
                            onClick={() => this.act(() => this.tests.run())}>
                            <span className="codicon codicon-play" aria-hidden="true" />
                        </button>}
                </React.Fragment>
                : <button className="pw-command" onClick={() => this.act(() => this.tests.configure())}>Test komutunu ayarla</button>)}
            {this.renderTheme()}
        </React.Fragment>;
    }
}
