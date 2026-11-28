import { DARK_THEME, LIGHT_THEME } from './theme.js';

const KEY = 'patchway.theme';

/** Patchway'in kendi düğmeleriyle yapılan son seçim; hiç seçilmediyse koyu. */
export const chosenTheme = (): string => window.localStorage.getItem(KEY) === LIGHT_THEME.id ? LIGHT_THEME.id : DARK_THEME.id;

export const rememberTheme = (id: string): void => window.localStorage.setItem(KEY, id);
