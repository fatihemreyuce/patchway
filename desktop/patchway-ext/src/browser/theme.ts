// Nötr grafit ve beyaz; tek vurgu rengi mavi. Yeşil ve kırmızı yalnızca fark ve test sonucunda.
interface Palette {
    editor: string; panel: string; raised: string; line: string; text: string; dim: string; faint: string;
    accent: string; fill: string; select: string; hover: string; add: string; del: string; green: string; red: string;
    keyword: string; string: string; number: string; call: string; type: string; comment: string;
    /** Terminal renkleri; `TERMINAL_COLORS` sırasıyla. */
    ansi: string[];
}

const TERMINAL_COLORS = ['Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White', 'BrightBlack', 'BrightRed', 'BrightGreen', 'BrightYellow', 'BrightBlue', 'BrightMagenta', 'BrightCyan', 'BrightWhite'];

const DARK: Palette = {
    editor: '#1e1f22', panel: '#2b2d30', raised: '#35373b', line: '#393b40', text: '#dfe1e5', dim: '#a0a4ad', faint: '#8b9098',
    accent: '#7aa9ff', fill: '#3566d0', select: '#2e436e', hover: '#35373b', add: '#243a2b', del: '#42292b',
    green: '#6cc47a', red: '#f07b7b',
    keyword: '#d89a7a', string: '#7fbf88', number: '#5fd0da', call: '#8ac4ff', type: '#c3a6ff', comment: '#8b9098',
    ansi: ['#43454a', '#f07b7b', '#6cc47a', '#e0b65c', '#6ea2f5', '#c3a6ff', '#5fd0da', '#c9ccd3', '#8b9098', '#ff9a9a', '#8fdc9b', '#f2cd7d', '#96bdff', '#d7c2ff', '#86e4ec', '#f2f3f5'],
};
const LIGHT: Palette = {
    editor: '#ffffff', panel: '#f7f8fa', raised: '#ffffff', line: '#e4e5ea', text: '#1e1f22', dim: '#5a5e6b', faint: '#6a6e7a',
    accent: '#2557c4', fill: '#2f66d9', select: '#d4e2ff', hover: '#ebecf0', add: '#e4f5e5', del: '#fdebea',
    green: '#1e7a2e', red: '#b3261e',
    keyword: '#0033b3', string: '#067d17', number: '#1750eb', call: '#00627a', type: '#6f3dad', comment: '#6a6e7a',
    ansi: ['#1e1f22', '#b3261e', '#1e7a2e', '#8a5a00', '#2557c4', '#7a3fb0', '#00707c', '#5a5e6b', '#6a6e7a', '#c9362d', '#25883a', '#9c6a00', '#2f66d9', '#8c4fc4', '#00808d', '#3a3d45'],
};

function theme(id: string, label: string, type: 'dark' | 'light', p: Palette) {
    const rule = (scope: string[], foreground: string) => ({ scope, settings: { foreground } });
    return {
        id,
        label,
        uiTheme: type === 'dark' ? 'vs-dark' as const : 'vs' as const,
        json: {
            name: label,
            type,
            colors: {
                'foreground': p.text, 'descriptionForeground': p.dim, 'focusBorder': p.accent, 'icon.foreground': p.dim,
                'editor.background': p.editor, 'editor.foreground': p.text, 'editorLineNumber.foreground': p.faint,
                'editorLineNumber.activeForeground': p.text, 'editorCursor.foreground': p.text,
                'editor.selectionBackground': p.select, 'editor.lineHighlightBackground': p.hover,
                'titleBar.activeBackground': p.panel, 'titleBar.activeForeground': p.text, 'titleBar.inactiveBackground': p.panel,
                'titleBar.border': p.line, 'menu.background': p.raised, 'menu.foreground': p.text,
                'menu.selectionBackground': p.select, 'menu.selectionForeground': p.text,
                'activityBar.background': p.panel, 'activityBar.foreground': p.text, 'activityBar.inactiveForeground': p.faint,
                'activityBar.activeBorder': p.accent, 'activityBar.border': p.line,
                'activityBarBadge.background': p.fill, 'activityBarBadge.foreground': '#ffffff',
                'sideBar.background': p.panel, 'sideBar.foreground': p.text, 'sideBar.border': p.line,
                'sideBarSectionHeader.background': p.panel, 'sideBarSectionHeader.border': p.line,
                'list.activeSelectionBackground': p.select, 'list.activeSelectionForeground': p.text,
                'list.inactiveSelectionBackground': p.select, 'list.hoverBackground': p.hover, 'list.warningForeground': p.accent,
                'tree.indentGuidesStroke': p.line, 'tree.inactiveIndentGuidesStroke': p.line,
                'editorGroupHeader.tabsBackground': p.panel, 'editorGroup.border': p.line,
                'tab.activeBackground': p.editor, 'tab.activeForeground': p.text, 'tab.inactiveBackground': p.panel,
                'tab.inactiveForeground': p.dim, 'tab.border': p.panel, 'tab.activeBorder': p.accent,
                'panel.background': p.editor, 'panel.border': p.line, 'panelTitle.activeForeground': p.text,
                'panelTitle.inactiveForeground': p.dim, 'panelTitle.activeBorder': p.accent,
                'terminal.background': p.editor, 'terminal.foreground': p.text, 'terminalCursor.foreground': p.text,
                ...Object.fromEntries(TERMINAL_COLORS.map((color, i) => [`terminal.ansi${color}`, p.ansi[i]])),
                'statusBar.background': p.panel, 'statusBar.foreground': p.dim, 'statusBar.border': p.line,
                'statusBar.noFolderBackground': p.panel,
                'button.background': p.fill, 'button.foreground': '#ffffff', 'button.hoverBackground': p.fill,
                'secondaryButton.background': p.raised, 'secondaryButton.foreground': p.text,
                'input.background': p.editor, 'input.border': p.line, 'input.foreground': p.text, 'dropdown.background': p.raised,
                'quickInput.background': p.panel, 'editorWidget.background': p.panel, 'editorWidget.border': p.line,
                'notifications.background': p.panel, 'badge.background': p.fill, 'badge.foreground': '#ffffff',
                'progressBar.background': p.accent, 'errorForeground': p.red, 'textLink.foreground': p.accent,
                'diffEditor.insertedLineBackground': p.add, 'diffEditor.removedLineBackground': p.del,
                'gitDecoration.addedResourceForeground': p.green,
            },
            tokenColors: [
                rule(['comment'], p.comment), rule(['keyword', 'storage'], p.keyword),
                rule(['string'], p.string), rule(['constant.numeric', 'constant.language'], p.number),
                rule(['entity.name.type', 'support.type'], p.type), rule(['entity.name.function', 'support.function'], p.call),
            ],
        },
    };
}

export const DARK_THEME = theme('patchway', 'Patchway Koyu', 'dark', DARK);
export const LIGHT_THEME = theme('patchway-light', 'Patchway Açık', 'light', LIGHT);
