import { tr } from '../common/i18n.js';
import { ThemeDef, themeId, THEMES } from '../common/themes.js';
// "Cam ve derinlik": yüzeyler saydamdır, rengi arkadaki zemin ve cam paneller verir (bkz. style/glass.css).
/** Saydam yüzey; açılır pencereler dışındaki bütün zeminler budur. */
const CLEAR = '#00000000';

interface Palette {
    /** Editör zemini: Monaco saydamlığı attığı için düz renktir; ana alanda stil ile saydamlaştırılır. */
    editor: string;
    pop: string; line: string; text: string; dim: string; faint: string;
    accent: string; fill: string; onFill: string; select: string; pick: string; hover: string;
    add: string; del: string; green: string; red: string;
    keyword: string; string: string; number: string; call: string; type: string; comment: string;
    /** Terminal renkleri; TERMINAL_COLORS sırasıyla. */
    ansi: string[];
}

const TERMINAL_COLORS = ['Black', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White', 'BrightBlack', 'BrightRed', 'BrightGreen', 'BrightYellow', 'BrightBlue', 'BrightMagenta', 'BrightCyan', 'BrightWhite'];

const DARK: Palette = {
    editor: '#0b1124', pop: '#161e3a', line: '#ffffff1c', text: '#eef2ff', dim: '#a3aecd', faint: '#7c88ab',
    accent: '#7db3ff', fill: '#f4f7ff', onFill: '#0b1226', select: '#7db3ff40', pick: '#ffffff1f', hover: '#ffffff12',
    add: '#26c48c2b', del: '#f460742b', green: '#4fe0a8', red: '#ff8d9d',
    keyword: '#ff9d82', string: '#7ee2b8', number: '#74c7ff', call: '#a9c6ff', type: '#d3b8ff', comment: '#7c88ab',
    ansi: ['#3b466b', '#ff8d9d', '#4fe0a8', '#ffc861', '#7db3ff', '#d3b8ff', '#5fdbe4', '#cdd5ee', '#7c88ab', '#ffadb8', '#86ecc2', '#ffda8f', '#a6caff', '#e3d2ff', '#92e8ee', '#ffffff'],
};
const LIGHT: Palette = {
    editor: '#f9fbff', pop: '#ffffff', line: '#2a3c781f', text: '#131a33', dim: '#52608a', faint: '#66718f',
    accent: '#1d4fd0', fill: '#16213f', onFill: '#ffffff', select: '#2563eb30', pick: '#2563eb1f', hover: '#192d640f',
    add: '#10a06926', del: '#dc325021', green: '#08764f', red: '#b8233e',
    keyword: '#b4380f', string: '#08764f', number: '#0b5cad', call: '#3344a8', type: '#6f3dad', comment: '#66718f',
    ansi: ['#131a33', '#b8233e', '#08764f', '#8a5700', '#1d4fd0', '#7a3fb0', '#00707c', '#52608a', '#66718f', '#cc2f4a', '#0a8c5e', '#9a6100', '#2f66d9', '#8c4fc4', '#00808d', '#2c3557'],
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
                'editor.background': p.editor, 'editor.foreground': p.text, 'editorGutter.background': CLEAR,
                'editorLineNumber.foreground': p.faint, 'editorLineNumber.activeForeground': p.text, 'editorCursor.foreground': p.text,
                'editor.selectionBackground': p.select, 'editor.lineHighlightBackground': p.hover, 'editor.lineHighlightBorder': CLEAR,
                'editorStickyScroll.background': p.pop, 'breadcrumb.background': CLEAR,
                'titleBar.activeBackground': CLEAR, 'titleBar.activeForeground': p.text, 'titleBar.inactiveBackground': CLEAR,
                'titleBar.border': CLEAR, 'menu.background': p.pop, 'menu.foreground': p.text, 'menu.border': p.line,
                'menu.selectionBackground': p.pick, 'menu.selectionForeground': p.text,
                'activityBar.background': CLEAR, 'activityBar.border': CLEAR,
                'activityBarBadge.background': p.fill, 'activityBarBadge.foreground': p.onFill,
                'sideBar.background': CLEAR, 'sideBar.foreground': p.text, 'sideBar.border': CLEAR,
                'sideBarSectionHeader.background': CLEAR, 'sideBarSectionHeader.border': p.line,
                'list.activeSelectionBackground': p.pick, 'list.activeSelectionForeground': p.text,
                'list.inactiveSelectionBackground': p.pick, 'list.hoverBackground': p.hover, 'list.warningForeground': p.accent,
                'tree.indentGuidesStroke': p.line, 'tree.inactiveIndentGuidesStroke': p.line,
                'editorGroupHeader.tabsBackground': CLEAR, 'editorGroup.border': p.line,
                'tab.activeBackground': p.pick, 'tab.activeForeground': p.text, 'tab.inactiveBackground': CLEAR,
                'tab.inactiveForeground': p.dim, 'tab.border': CLEAR, 'tab.activeBorder': CLEAR,
                'panel.background': CLEAR, 'panel.border': CLEAR, 'panelTitle.activeForeground': p.text,
                'panelTitle.inactiveForeground': p.dim, 'panelTitle.activeBorder': p.accent,
                // Saydam zeminde terminal kendini siyah sanar: ters yazı kutuya döner, ajanlar yanlış renk seçer.
                'terminal.background': p.editor, 'terminal.foreground': p.text, 'terminalCursor.foreground': p.text,
                ...Object.fromEntries(TERMINAL_COLORS.map((color, i) => [`terminal.ansi${color}`, p.ansi[i]])),
                'statusBar.background': CLEAR, 'statusBar.foreground': p.dim, 'statusBar.border': CLEAR,
                'statusBar.noFolderBackground': CLEAR,
                'button.background': p.fill, 'button.foreground': p.onFill, 'button.hoverBackground': p.fill,
                'secondaryButton.background': p.pick, 'secondaryButton.foreground': p.text,
                'input.background': p.hover, 'input.border': p.line, 'input.foreground': p.text, 'dropdown.background': p.pop,
                'quickInput.background': p.pop, 'editorWidget.background': p.pop, 'editorWidget.border': p.line,
                'notifications.background': p.pop, 'badge.background': p.fill, 'badge.foreground': p.onFill,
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

export const DARK_THEME = theme('patchway', tr('Patchway Koyu'), 'dark', DARK);
export const LIGHT_THEME = theme('patchway-light', tr('Patchway Açık'), 'light', LIGHT);

/** Malzeme temalarının editör ve terminal renkleri tema tanımından türetilir. */
function palette({ type, colors: c }: ThemeDef): Palette {
    const dark = type === 'dark';
    const base = dark ? [c.line.slice(0, 7), c.red, c.green, c.warn, c.call, c.keyword, c.string, c.text]
        : [c.text, c.red, c.green, c.warn, c.call, c.keyword, c.string, c.dim];
    const bright = [c.dim, c.red, c.green, c.warn, c.call, c.keyword, c.string, dark ? '#ffffff' : c.text];
    return {
        editor: c.pop, pop: c.pop, line: c.line, text: c.text, dim: c.dim, faint: c.dim,
        accent: c.accent, fill: c.text, onFill: c.pop, select: `${c.accent}40`, pick: c.pick, hover: c.hover,
        // Fark zemini düz renktir; kod renklerinin okunurluğu bu renklerle ölçülür.
        add: c.add, del: c.del, green: c.green, red: c.red,
        keyword: c.keyword, string: c.string, number: c.accent, call: c.call, type: c.warn, comment: c.dim,
        ansi: [...base, ...bright],
    };
}

export const ALL_THEMES = [DARK_THEME, LIGHT_THEME, ...THEMES.filter(def => def.group !== 'classic')
    .map(def => theme(themeId(def), `Patchway ${def.name}`, def.type, palette(def)))];
