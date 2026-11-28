import { injectable } from '@theia/core/shared/inversify';
import { TerminalWidgetImpl } from '@theia/terminal/lib/browser/terminal-widget-impl';

/** Yazı ile zemin arasındaki en düşük karşıtlık oranı. */
const CONTRAST = 4.5;

/**
 * Terminal ajanları renklerini çoğu zaman koyu zemine göre seçer; açık temada okunmaz kalan renkler
 * terminalin kendisi tarafından koyulaştırılır.
 */
@injectable()
export class ReadableTerminal extends TerminalWidgetImpl {

    protected override init(): void {
        super.init();
        this.term.options.minimumContrastRatio = CONTRAST;
    }
}
