import { themeById } from '../common/themes.js';
import { DARK_THEME } from './theme.js';

const KEY = 'patchway.theme';

/** Patchway'in kendi düğmeleriyle yapılan son seçim; hiç seçilmediyse koyu. */
export const chosenTheme = (): string => themeById(window.localStorage.getItem(KEY) ?? undefined) ? window.localStorage.getItem(KEY)! : DARK_THEME.id;

export const rememberTheme = (id: string): void => window.localStorage.setItem(KEY, id);
