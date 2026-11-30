import { CommandService } from '@theia/core/lib/common/command';
import { DisposableCollection } from '@theia/core/lib/common/disposable';
import { inject, injectable, postConstruct } from '@theia/core/shared/inversify';
import * as React from '@theia/core/shared/react';
import { ReactWidget } from '@theia/core/lib/browser/widgets/react-widget';
import { EditorManager } from '@theia/editor/lib/browser';
import { ProblemManager } from '@theia/markers/lib/browser/problem/problem-manager';
import { NotificationManager } from '@theia/messages/lib/browser/notifications-manager';
import * as monaco from '@theia/monaco-editor-core';
import { tr } from '../common/i18n.js';
import { WaitingService } from './waiting-service.js';
import { WaitingView } from './waiting-view.js';
import { UpdateModel } from './update-model.js';

/** Başlığın sağındaki bilgiler: imlecin yeri, dosyanın dili, sorunlar ve bildirimler. */
@injectable()
export class EditorInfo extends ReactWidget {

    static readonly ID = 'patchway-info';

    @inject(EditorManager) protected readonly editors: EditorManager;
    @inject(ProblemManager) protected readonly problems: ProblemManager;
    @inject(NotificationManager) protected readonly notifications: NotificationManager;
    @inject(CommandService) protected readonly commands: CommandService;
    @inject(WaitingService) protected readonly agents: WaitingService;
    @inject(WaitingView) protected readonly waitingView: WaitingView;

    @inject(UpdateModel) protected readonly updates: UpdateModel;

    protected readonly listening = new DisposableCollection();
    protected waiting = 0;

    @postConstruct()
    protected init(): void {
        this.id = EditorInfo.ID;
        this.toDispose.push(this.listening);
        this.toDispose.push(this.agents.onDidChange(() => this.update()));
        this.toDispose.push(this.updates.onDidChange(() => this.update()));
        this.toDispose.push(this.editors.onCurrentEditorChanged(() => this.follow()));
        this.toDispose.push(this.problems.onDidChangeMarkers(() => this.update()));
        this.toDispose.push(this.notifications.onUpdated(event => {
            this.waiting = event.notifications.length;
            this.update();
        }));
        this.follow();
    }

    protected follow(): void {
        this.listening.dispose();
        const editor = this.editors.currentEditor?.editor;
        if (editor) {
            this.listening.push(editor.onCursorPositionChanged(() => this.update()));
            this.listening.push(editor.onLanguageChanged(() => this.update()));
        }
        this.update();
    }

    protected button(label: string, command: string, content: React.ReactNode, className = ''): React.ReactNode {
        return <button className={className} title={label} aria-label={label} onClick={() => this.commands.executeCommand(command)}>{content}</button>;
    }

    protected render(): React.ReactNode {
        const editor = this.editors.currentEditor?.editor;
        const language = editor && monaco.languages.getLanguages().find(candidate => candidate.id === editor.document.languageId);
        const { errors, warnings } = this.problems.getProblemStat();
        const count = this.agents.items.length;
        const label = count ? tr('{0} ajan bekliyor', count) : tr('Bekleyenler');
        const version = this.updates.offered;
        return <React.Fragment>
            {version && <button className="pw-update-pill" onClick={() => this.commands.executeCommand('patchway.update.open')}>
                <span className="codicon codicon-arrow-down" aria-hidden="true" /><span>{tr('Yeni sürüm {0}', version)}</span>
            </button>}
            <button className="pw-waiting-button" data-count={count || undefined} title={label} aria-label={label}
                onClick={() => this.waitingView.toggle()}>
                <span className={`codicon codicon-${count ? 'bell-dot' : 'comment-discussion'}`} aria-hidden="true" />
                {count > 0 && <span>{tr('{0} bekliyor', count)}</span>}
            </button>
            {editor && this.button(tr('Satıra git'), 'editor.action.gotoLine',
                <span>{tr('Satır')}{' '}{editor.cursor.line + 1}{tr(', Sütun')}{' '}{editor.cursor.character + 1}</span>, 'pw-info-place')}
            {editor && this.button(tr('Dosyanın dilini değiştir'), 'textEditor.change.language',
                <span>{language?.aliases?.[0] ?? editor.document.languageId}</span>, 'pw-info-language')}
            {(errors > 0 || warnings > 0) && this.button(tr('{0} hata, {1} uyarı', errors, warnings), 'problemsView:toggle', <React.Fragment>
                <span className="codicon codicon-error" aria-hidden="true" />{errors}
                <span className="codicon codicon-warning" aria-hidden="true" />{warnings}
            </React.Fragment>, 'pw-info-problems')}
            {this.button(tr('Bildirimler'), 'notifications.commands.toggle', <React.Fragment>
                <span className="codicon codicon-bell" aria-hidden="true" />
                {this.waiting > 0 && <span className="pw-badge">{this.waiting}</span>}
            </React.Fragment>)}
        </React.Fragment>;
    }
}
