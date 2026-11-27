import { injectable } from '@theia/core/shared/inversify';
import { TerminalWidgetImpl } from '@theia/terminal/lib/browser/terminal-widget-impl';

/** Terminal zemini saydamdır; arkasındaki cam panel görünür. */
@injectable()
export class ClearTerminal extends TerminalWidgetImpl {

    protected override init(): void {
        super.init();
        this.term.options.allowTransparency = true;
    }
}
