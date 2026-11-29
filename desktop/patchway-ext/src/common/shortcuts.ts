import { tr } from './i18n.js';
import { Platform, PLATFORM } from './platform.js';
/*
 * Patchway'in klavye kısayolları. Ctrl+Alt kullanılmaz (Türkçe klavyede AltGr'dir). Tek Alt'lı
 * harfler yalnızca editörde geçerlidir; terminaldeki ajanın kendi tuşları ona kalır.
 */
export interface Shortcut {
    id: string;
    label: string;
    key: string;
    group: string;
    when?: string;
}

export const SHORTCUTS = [
    { id: 'patchway.review.next', group: tr('İnceleme'), label: tr('Sonraki değişikliğe git'), key: 'f7', when: 'editorTextFocus' },
    { id: 'patchway.review.previous', group: tr('İnceleme'), label: tr('Önceki değişikliğe git'), key: 'shift+f7', when: 'editorTextFocus' },
    { id: 'patchway.review.keep', group: tr('İnceleme'), label: tr('İmleçteki değişikliği tut'), key: 'alt+t', when: 'editorTextFocus' },
    { id: 'patchway.review.revert', group: tr('İnceleme'), label: tr('İmleçteki değişikliği geri al'), key: 'alt+g', when: 'editorTextFocus' },
    { id: 'patchway.review.note', group: tr('İnceleme'), label: tr('İmleçteki değişikliğe not yaz'), key: 'alt+n', when: 'editorTextFocus' },
    { id: 'patchway.agent.sendSelection', group: tr('Ajan'), label: tr('Seçili satırları ajana gönder'), key: 'alt+a', when: 'editorTextFocus' },
    { id: 'patchway.agent.new', group: tr('Ajan'), label: tr('Yeni ajan veya terminal'), key: 'alt+shift+n' },
    { id: 'patchway.agent.next', group: tr('Ajan'), label: tr('Sonraki ajan sekmesi'), key: 'alt+shift+l' },
    { id: 'patchway.agent.previous', group: tr('Ajan'), label: tr('Önceki ajan sekmesi'), key: 'alt+shift+j' },
    { id: 'patchway.agent.waiting', group: tr('Ajan'), label: tr('Sıradaki bekleyen ajana git'), key: 'alt+shift+w' },
    { id: 'patchway.task.toggle', group: tr('Ajan'), label: tr('Görevi başlat veya bitir'), key: 'alt+shift+b' },
    { id: 'patchway.panel.files', group: tr('Paneller'), label: tr('Dosyaları aç veya kapat'), key: 'ctrlcmd+shift+e' },
    { id: 'patchway.panel.changes', group: tr('Paneller'), label: tr('Değişiklikleri aç veya kapat'), key: 'ctrlcmd+shift+g' },
    { id: 'patchway.panel.git', group: tr('Paneller'), label: tr('Git panelini aç veya kapat'), key: 'alt+shift+g' },
    { id: 'patchway.panel.agent', group: tr('Paneller'), label: tr('Ajan panelini aç veya kapat'), key: 'ctrlcmd+shift+a' },
    { id: 'patchway.panel.terminal', group: tr('Paneller'), label: tr('Terminali aç veya kapat'), key: 'ctrlcmd+j' },
    { id: 'patchway.test.run', group: tr('Diğer'), label: tr('Testi çalıştır'), key: 'alt+shift+t' },
    { id: 'patchway.theme.toggle', group: tr('Diğer'), label: tr('Açık ve koyu temayı değiştir'), key: 'alt+shift+k' },
    { id: 'patchway.settings.open', group: tr('Diğer'), label: tr('Ayarları aç veya kapat'), key: 'ctrlcmd+,' },
    { id: 'patchway.shortcuts.show', group: tr('Diğer'), label: tr('Klavye kısayollarını göster'), key: 'alt+shift+y' },
] as const satisfies readonly Shortcut[];

export type ShortcutId = typeof SHORTCUTS[number]['id'];

const NAMES: Record<string, string> = { ctrlcmd: 'Ctrl' };
const MAC: Record<string, string> = { ctrlcmd: 'Cmd', alt: 'Option' };

export const keyLabel = (key: string, platform: Platform = PLATFORM): string =>
    key.split('+').map(part => (platform === 'mac' ? MAC[part] : undefined) ?? NAMES[part] ?? part[0].toUpperCase() + part.slice(1)).join('+');

export const labelFor = (id: ShortcutId): string => keyLabel(SHORTCUTS.find(shortcut => shortcut.id === id)!.key);
