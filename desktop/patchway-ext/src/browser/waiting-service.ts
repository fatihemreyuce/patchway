import { Emitter } from '@theia/core/lib/common/event';
import { injectable } from '@theia/core/shared/inversify';
import { sortWaiting, WaitingKind } from '../common/waiting.js';
import { tr } from '../common/i18n.js';
import { readSettings } from './settings-store.js';

export interface WaitingEntry {
    key: string;
    kind: WaitingKind;
    name: string;
    logo?: string;
    detail: string;
    since: number;
    /** Ajanın sekmesine götürür. */
    go: () => void;
}

export const waitingLabel = (kind: WaitingKind): string =>
    kind === 'permission' ? tr('Onay bekliyor') : kind === 'input' ? tr('Cevabını bekliyor') : tr('Bekliyor olabilir');

/** Seni bekleyen ajanların listesi; ajan paneli doldurur, üst çubuk gösterir. */
@injectable()
export class WaitingService {

    items: WaitingEntry[] = [];

    protected readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    protected signature = '';

    set(items: WaitingEntry[]): void {
        const sorted = sortWaiting(items);
        const signature = sorted.map(item => `${item.key}/${item.kind}/${item.detail}`).join('\n');
        if (signature === this.signature) {
            return;
        }
        const known = new Set(this.items.map(item => `${item.key}/${item.kind}`));
        this.items = sorted;
        this.signature = signature;
        // Tahmine dayalı bekleyiş için masaüstü bildirimi çıkmaz; yanlış alarm olur.
        const fresh = sorted.find(item => item.kind !== 'maybe' && !known.has(`${item.key}/${item.kind}`));
        if (fresh && !document.hasFocus()) {
            this.announce(fresh);
        }
        this.changed.fire();
    }

    next(): void {
        this.items[0]?.go();
    }

    protected announce(item: WaitingEntry): void {
        const settings = readSettings();
        if (settings.notifyDesktop) {
            const notice = new Notification(`${item.name}: ${waitingLabel(item.kind)}`, { body: item.detail, silent: true });
            notice.onclick = () => {
                window.focus();
                item.go();
            };
        }
        if (settings.notifySound) {
            beep();
        }
    }
}

/** Kısa uyarı sesi; ses dosyası taşınmaz. */
function beep(): void {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(.08, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .35);
    tone.connect(volume).connect(audio.destination);
    tone.onended = () => audio.close();
    tone.start();
    tone.stop(audio.currentTime + .36);
}
