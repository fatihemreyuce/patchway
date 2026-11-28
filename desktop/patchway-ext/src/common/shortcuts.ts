/*
 * Patchway'in klavye kısayolları. Ctrl+Alt kullanılmaz (Türkçe klavyede AltGr'dir). Tek Alt'lı
 * harfler yalnızca editörde geçerlidir; terminaldeki ajanın kendi tuşları ona kalır.
 */
export interface Shortcut {
    id: string;
    label: string;
    key: string;
    group: 'İnceleme' | 'Ajan' | 'Paneller' | 'Diğer';
    when?: string;
}

export const SHORTCUTS = [
    { id: 'patchway.review.next', group: 'İnceleme', label: 'Sonraki değişikliğe git', key: 'f7', when: 'editorTextFocus' },
    { id: 'patchway.review.previous', group: 'İnceleme', label: 'Önceki değişikliğe git', key: 'shift+f7', when: 'editorTextFocus' },
    { id: 'patchway.review.keep', group: 'İnceleme', label: 'İmleçteki değişikliği tut', key: 'alt+t', when: 'editorTextFocus' },
    { id: 'patchway.review.revert', group: 'İnceleme', label: 'İmleçteki değişikliği geri al', key: 'alt+g', when: 'editorTextFocus' },
    { id: 'patchway.review.note', group: 'İnceleme', label: 'İmleçteki değişikliğe not yaz', key: 'alt+n', when: 'editorTextFocus' },
    { id: 'patchway.agent.sendSelection', group: 'Ajan', label: 'Seçili satırları ajana gönder', key: 'alt+a', when: 'editorTextFocus' },
    { id: 'patchway.agent.new', group: 'Ajan', label: 'Yeni ajan veya terminal', key: 'alt+shift+n' },
    { id: 'patchway.agent.next', group: 'Ajan', label: 'Sonraki ajan sekmesi', key: 'alt+shift+l' },
    { id: 'patchway.agent.previous', group: 'Ajan', label: 'Önceki ajan sekmesi', key: 'alt+shift+j' },
    { id: 'patchway.task.toggle', group: 'Ajan', label: 'Görevi başlat veya bitir', key: 'alt+shift+b' },
    { id: 'patchway.panel.files', group: 'Paneller', label: 'Dosyaları aç veya kapat', key: 'ctrlcmd+shift+e' },
    { id: 'patchway.panel.changes', group: 'Paneller', label: 'Değişiklikleri aç veya kapat', key: 'ctrlcmd+shift+g' },
    { id: 'patchway.panel.git', group: 'Paneller', label: 'Git panelini aç veya kapat', key: 'alt+shift+g' },
    { id: 'patchway.panel.agent', group: 'Paneller', label: 'Ajan panelini aç veya kapat', key: 'ctrlcmd+shift+a' },
    { id: 'patchway.panel.terminal', group: 'Paneller', label: 'Terminali aç veya kapat', key: 'ctrlcmd+j' },
    { id: 'patchway.test.run', group: 'Diğer', label: 'Testi çalıştır', key: 'alt+shift+t' },
    { id: 'patchway.theme.toggle', group: 'Diğer', label: 'Açık ve koyu temayı değiştir', key: 'alt+shift+k' },
    { id: 'patchway.settings.open', group: 'Diğer', label: 'Ayarları aç veya kapat', key: 'ctrlcmd+,' },
    { id: 'patchway.shortcuts.show', group: 'Diğer', label: 'Klavye kısayollarını göster', key: 'alt+shift+y' },
] as const satisfies readonly Shortcut[];

export type ShortcutId = typeof SHORTCUTS[number]['id'];

const NAMES: Record<string, string> = { ctrlcmd: 'Ctrl' };

export const keyLabel = (key: string): string =>
    key.split('+').map(part => NAMES[part] ?? part[0].toUpperCase() + part.slice(1)).join('+');

export const labelFor = (id: ShortcutId): string => keyLabel(SHORTCUTS.find(shortcut => shortcut.id === id)!.key);
