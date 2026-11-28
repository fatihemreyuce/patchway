/* Önizlenen sayfanın içinde çalışan küçük betikler. Metin olarak gönderilir; sayfanın dünyasında çalışır. */

/** Fareyle bir öğe seçtirir; tıklanınca bilgisiyle, Esc veya iptalde `null` ile sonuçlanır. */
export const PICK = `new Promise(resolve => {
    window.__patchwayPick && window.__patchwayPick();
    const box = document.createElement('div');
    const label = document.createElement('div');
    box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #2f7bff;border-radius:6px;background:rgba(47,123,255,.12);box-shadow:0 0 0 4px rgba(18,191,174,.25);display:none';
    label.style.cssText = 'position:absolute;bottom:100%;left:-2px;margin-bottom:4px;padding:2px 8px;border-radius:7px;background:#16213f;color:#fff;font:600 11px monospace;white-space:nowrap';
    box.appendChild(label);
    document.documentElement.appendChild(box);
    const escape = value => window.CSS && CSS.escape ? CSS.escape(value) : value;
    const selector = element => {
        const parts = [];
        for (let node = element; node && node.nodeType === 1 && node !== document.documentElement; node = node.parentElement) {
            if (node.id) { parts.unshift('#' + escape(node.id)); break; }
            let part = node.localName + [...node.classList].slice(0, 2).map(name => '.' + escape(name)).join('');
            const same = node.parentElement ? [...node.parentElement.children].filter(other => other.localName === node.localName) : [];
            if (same.length > 1) { part += ':nth-of-type(' + (same.indexOf(node) + 1) + ')'; }
            parts.unshift(part);
            if (document.querySelectorAll(parts.join(' > ')).length === 1) { break; }
        }
        return parts.join(' > ');
    };
    const component = element => {
        for (let node = element; node; node = node.parentElement) {
            const key = Object.keys(node).find(name => name.startsWith('__reactFiber'));
            for (let fiber = key && node[key]; fiber; fiber = fiber.return) {
                const type = fiber.type;
                const name = type && typeof type !== 'string' && (type.displayName || type.name);
                if (name) { return name; }
            }
            const vue = node.__vueParentComponent && node.__vueParentComponent.type;
            if (vue && (vue.__name || vue.name)) { return vue.__name || vue.name; }
        }
        return '';
    };
    const move = event => {
        const rect = event.target.getBoundingClientRect();
        Object.assign(box.style, { display: 'block', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
        label.textContent = selector(event.target).split(' > ').pop();
    };
    const stop = event => { event.preventDefault(); event.stopImmediatePropagation(); };
    const click = event => {
        stop(event);
        const element = event.target;
        done({ selector: selector(element), tag: element.localName, text: element.innerText || element.alt || element.value || '', html: element.outerHTML.slice(0, 600), component: component(element) });
    };
    const key = event => { if (event.key === 'Escape') { stop(event); done(null); } };
    const events = [['mousemove', move], ['click', click], ['keydown', key], ['mousedown', stop], ['mouseup', stop], ['pointerdown', stop], ['pointerup', stop], ['submit', stop]];
    const done = value => {
        events.forEach(([name, handler]) => window.removeEventListener(name, handler, true));
        box.remove();
        delete window.__patchwayPick;
        resolve(value);
    };
    events.forEach(([name, handler]) => window.addEventListener(name, handler, true));
    window.__patchwayPick = () => done(null);
})`;

export const CANCEL = 'window.__patchwayPick && window.__patchwayPick()';

/** İşaretlenen öğelerin köşesine numara koyar. */
export const markers = (selectors: string[]): string => `(() => {
    document.querySelectorAll('[data-patchway-pin]').forEach(pin => pin.remove());
    ${JSON.stringify(selectors)}.forEach((selector, index) => {
        let element;
        try { element = document.querySelector(selector); } catch { return; }
        if (!element) { return; }
        const rect = element.getBoundingClientRect();
        const pin = document.createElement('div');
        pin.setAttribute('data-patchway-pin', '');
        pin.textContent = index + 1;
        pin.style.cssText = 'position:absolute;z-index:2147483646;display:grid;place-items:center;width:24px;height:24px;border:2px solid #fff;border-radius:99px 99px 99px 4px;background:linear-gradient(135deg,#2864dc,#0a877c);color:#fff;font:700 12px sans-serif;box-shadow:0 6px 16px rgba(0,0,0,.35);pointer-events:none';
        pin.style.left = (rect.right + scrollX - 14) + 'px';
        pin.style.top = Math.max(2, rect.top + scrollY - 12) + 'px';
        document.documentElement.appendChild(pin);
    });
})()`;
