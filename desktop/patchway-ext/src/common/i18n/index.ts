import en from './en.js';
import ja from './ja.js';
import ko from './ko.js';
import zh from './zh.js';
import de from './de.js';
import es from './es.js';
import fr from './fr.js';
import it from './it.js';
import pt from './pt.js';
import ru from './ru.js';

/** Dil -> Türkçe metin -> karşılığı. */
export const TRANSLATIONS: Record<string, Record<string, string>> = { en, ja, ko, zh, de, es, fr, it, pt, ru };
