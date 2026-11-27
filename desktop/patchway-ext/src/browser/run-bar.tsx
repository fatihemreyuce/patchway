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

    @postConstruct()
    protected init(): void {
        this.id = RunBar.ID;
        this.addClass('pw-runbar');
        this.toDispose.push(this.tests.onDidChange(() => this.update()));
        this.update();
    }

    protected act = async (run: () => Promise<unknown>): Promise<void> => {
        try {
            await run();
        } catch (error) {
            this.messages.error(error instanceof Error ? error.message : String(error));
        }
    };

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
            <button className="pw-icon-button" title={TOGGLE_THEME.label} aria-label={TOGGLE_THEME.label}
                onClick={() => this.commands.executeCommand(TOGGLE_THEME.id)}>
                <span className="codicon codicon-color-mode" aria-hidden="true" />
            </button>
        </React.Fragment>;
    }
}
