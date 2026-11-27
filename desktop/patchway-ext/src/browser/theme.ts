// Tasarımın renkleri: mor mürekkep zemin, amber iplik.
const chrome = '#1b1924';
const editor = '#221f2d';
const raised = '#2e2a3d';
const line = '#36324a';
const text = '#e6e3ef';
const dim = '#a7a2ba';
const thread = '#f4b860';
const pass = '#6fd0b4';
const fail = '#f2788f';

export const PATCHWAY_THEME = {
    id: 'patchway',
    label: 'Patchway',
    uiTheme: 'vs-dark' as const,
    json: {
        name: 'Patchway',
        type: 'dark',
        colors: {
            'foreground': text, 'descriptionForeground': dim, 'focusBorder': thread, 'icon.foreground': dim,
            'editor.background': editor, 'editor.foreground': text, 'editorLineNumber.foreground': '#928da6',
            'editorLineNumber.activeForeground': text, 'editorCursor.foreground': thread,
            'editor.selectionBackground': '#4a4366', 'editor.lineHighlightBackground': '#2a2737',
            'titleBar.activeBackground': chrome, 'titleBar.activeForeground': text, 'titleBar.inactiveBackground': chrome,
            'titleBar.border': line, 'menu.background': raised, 'menu.foreground': text, 'menu.selectionBackground': '#4d4157',
            'activityBar.background': chrome, 'activityBar.foreground': text, 'activityBar.inactiveForeground': '#928da6',
            'activityBar.activeBorder': thread, 'activityBar.border': line, 'activityBarBadge.background': thread, 'activityBarBadge.foreground': chrome,
            'sideBar.background': chrome, 'sideBar.foreground': '#cfcbdc', 'sideBar.border': line, 'sideBarSectionHeader.background': chrome,
            'list.activeSelectionBackground': '#42353f', 'list.activeSelectionForeground': '#ffffff',
            'list.inactiveSelectionBackground': '#3a3038', 'list.hoverBackground': '#272433', 'tree.indentGuidesStroke': line,
            'editorGroupHeader.tabsBackground': chrome, 'editorGroup.border': line,
            'tab.activeBackground': editor, 'tab.activeForeground': text, 'tab.inactiveBackground': chrome,
            'tab.inactiveForeground': dim, 'tab.border': line, 'tab.activeBorderTop': thread,
            'panel.background': chrome, 'panel.border': line, 'panelTitle.activeForeground': text, 'panelTitle.activeBorder': thread,
            'terminal.background': chrome, 'terminal.foreground': '#cfcbdc', 'terminalCursor.foreground': thread,
            'statusBar.background': chrome, 'statusBar.foreground': dim, 'statusBar.border': line, 'statusBar.noFolderBackground': chrome,
            'button.background': thread, 'button.foreground': chrome, 'button.hoverBackground': '#ffc978',
            'input.background': editor, 'input.border': line, 'input.foreground': text, 'dropdown.background': raised,
            'quickInput.background': chrome, 'editorWidget.background': raised, 'notifications.background': raised,
            'badge.background': thread, 'badge.foreground': chrome, 'progressBar.background': thread,
            'gitDecoration.addedResourceForeground': pass, 'list.warningForeground': thread, 'tree.inactiveIndentGuidesStroke': line, 'errorForeground': fail, 'textLink.foreground': thread,
        },
        tokenColors: [
            { scope: 'comment', settings: { foreground: '#928da6' } },
            { scope: ['keyword', 'storage'], settings: { foreground: '#c3a6ff' } },
            { scope: ['string', 'constant.numeric', 'constant.language'], settings: { foreground: '#f2a48a' } },
            { scope: ['entity.name.type', 'support.type'], settings: { foreground: '#7fd9c4' } },
            { scope: ['entity.name.function', 'support.function'], settings: { foreground: '#8ec5ff' } },
        ],
    },
};
