/*
 * Arayüz dili. Anahtar Türkçe metnin kendisidir; çevirisi olmayan metin Türkçe görünür.
 * Seçim açılışta bir kez okunur: değiştirince pencere yeniden yüklenir.
 */
import { TRANSLATIONS } from './i18n/index.js';

export interface Language {
    id: string;
    /** Dilin kendi dilindeki adı. */
    name: string;
    /** Adının çeviri anahtarı. */
    label: string;
    /** Tarih ve saat biçimi. */
    locale: string;
}

export const LANGUAGES: Language[] = [
    { id: 'tr', name: 'Türkçe', label: 'Türkçe', locale: 'tr-TR' },
    { id: 'en', name: 'English', label: 'İngilizce', locale: 'en-GB' },
    { id: 'ja', name: '日本語', label: 'Japonca', locale: 'ja-JP' },
    { id: 'ko', name: '한국어', label: 'Korece', locale: 'ko-KR' },
    { id: 'zh', name: '简体中文', label: 'Çince', locale: 'zh-CN' },
    { id: 'de', name: 'Deutsch', label: 'Almanca', locale: 'de-DE' },
    { id: 'es', name: 'Español', label: 'İspanyolca', locale: 'es-ES' },
    { id: 'fr', name: 'Français', label: 'Fransızca', locale: 'fr-FR' },
    { id: 'it', name: 'Italiano', label: 'İtalyanca', locale: 'it-IT' },
    { id: 'pt', name: 'Português (BR)', label: 'Portekizce', locale: 'pt-BR' },
    { id: 'ru', name: 'Русский', label: 'Rusça', locale: 'ru-RU' },
];

/** Çevirisi hazır diller; yalnızca bunlar listelenir. */
export const available = (): Language[] => LANGUAGES.filter(candidate => candidate.id === 'tr' || candidate.id in TRANSLATIONS);

export const LANGUAGE_KEY = 'patchway.language';

const known = (id: string | null | undefined): string => LANGUAGES.some(language => language.id === id) ? id! : 'tr';

/**
 * Açılış dili: kullanıcının seçimi; seçim yoksa sistemin dili, o da desteklenmiyorsa İngilizce.
 */
export function startLanguage(saved: string | null | undefined, system: string | undefined): string {
    if (LANGUAGES.some(candidate => candidate.id === saved)) {
        return saved!;
    }
    const base = system?.toLowerCase().split('-')[0];
    return LANGUAGES.some(candidate => candidate.id === base) ? base! : 'en';
}

// Arka uç ve testler Türkçe başlar; arka uç dili arayüz bildirir.
let current = typeof window === 'undefined' ? 'tr'
    : startLanguage(window.localStorage.getItem(LANGUAGE_KEY), window.navigator.language);

export const language = (): string => current;

/** Arka uç ve testler dili buradan ayarlar. */
export const setLanguage = (id: string): void => {
    current = known(id);
};

export const locale = (): string => LANGUAGES.find(candidate => candidate.id === current)!.locale;

const fill = (text: string, args: unknown[]) => args.length ? text.replace(/\{(\d)\}/g, (_, index) => String(args[Number(index)])) : text;

/** Ajandan yanıtını seçili dilde isteyen ek satır; Türkçede istemler zaten Türkçedir. */
export const answerIn = (): string => current === 'tr' ? ''
    : `\nWrite your answer (and every "note" value) in ${LANGUAGES.find(candidate => candidate.id === current)!.name}.`;

/** Belirli bir dildeki karşılık; dil ekranındaki önizleme kullanır. */
export const translate = (id: string, key: string, ...args: unknown[]): string => fill(TRANSLATIONS[id]?.[key] ?? key, args);

export const tr = (key: string, ...args: unknown[]): string => translate(current, key, ...args);
