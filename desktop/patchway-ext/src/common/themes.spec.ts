import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ACCENTS, THEME_GROUPS, themeById, themeCss, themeId, THEMES } from './themes.js';

const luminance = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const ratio = (a: string, b: string) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + .05) / (low + .05);
};

describe('temalar', () => {
    it('kimlikler benzersizdir, klasik ikisi eski kimliklerini korur', () => {
        assert.equal(new Set(THEMES.map(themeId)).size, THEMES.length);
        assert.equal(themeById('patchway')?.id, 'dark');
        assert.equal(themeById('patchway-light')?.id, 'light');
        assert.equal(themeById('Light (Theia)'), undefined);
        for (const def of THEMES) {
            assert.ok(THEME_GROUPS.some(([group]) => group === def.group), def.id);
        }
    });

    it('her temada metin ve kod renkleri panel ve fark zeminlerinde okunur', () => {
        const low: string[] = [];
        for (const { id, colors: c } of THEMES) {
            const check = (ink: keyof typeof c, ground: keyof typeof c) => {
                const value = ratio(c[ink], c[ground]);
                if (value < 4.5) {
                    low.push(`${id} ${ink}/${ground} ${value.toFixed(2)}`);
                }
            };
            for (const ink of ['text', 'dim', 'accent', 'keyword', 'string', 'call', 'green', 'red', 'warn'] as const) {
                check(ink, 'pop');
            }
            for (const ground of ['add', 'del'] as const) {
                check('text', ground);
                check('keyword', ground);
            }
            check('onGo', 'goA');
            check('onGo', 'goB');
        }
        assert.deepEqual(low, []);
    });

    it('vurgu renklerinde beyaz yazı okunur', () => {
        for (const [color] of ACCENTS.filter(([value]) => value)) {
            assert.ok(ratio('#ffffff', color) >= 4.5, color);
        }
    });

    it('klasik temalar gövde rengini stil dosyasından alır, diğerleri buradan', () => {
        const css = themeCss();
        assert.ok(css.includes("body[data-pw-theme='paper'][data-pw-theme], .pw-theme-card[data-theme-card='paper']"));
        assert.ok(!css.includes("body[data-pw-theme='dark']"));
        // Doku adresleri stil kuralını bozacak karakter taşımaz.
        for (const def of THEMES) {
            assert.ok(!/[<>{}]/.test(def.texture), def.id);
        }
    });
});
