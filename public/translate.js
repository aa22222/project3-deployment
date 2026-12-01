(() => {
    const picker = document.getElementById('page-language');
    const status = document.getElementById('language-status');
    const originals = new WeakMap(), cache = new Map();
    const excluded = 'script, style, svg, #language-tools, [translate="no"]';
    const builtIn = window.shopLanguages;
    const notices = {
        es: 'Traducción integrada activa. Algunos nombres o detalles nuevos pueden aparecer en inglés.',
        zh: '正在使用内置翻译。部分新名称或详情可能显示为英语。',
        vi: 'Đang dùng bản dịch có sẵn. Một số tên hoặc chi tiết mới có thể bằng tiếng Anh.',
        hi: 'अंतर्निहित अनुवाद चालू है। कुछ नए नाम या विवरण अंग्रेज़ी में हो सकते हैं।',
        fr: 'Traductions intégrées actives. Certains nouveaux noms ou détails peuvent rester en anglais.',
        de: 'Integrierte Übersetzungen aktiv. Neue Namen oder Details können auf Englisch bleiben.',
        pt: 'Traduções integradas ativas. Alguns nomes ou detalhes novos podem permanecer em inglês.',
        ja: '内蔵の翻訳を使用しています。新しい名前や詳細の一部は英語で表示される場合があります。',
        ko: '내장 번역을 사용 중입니다. 새로운 이름이나 일부 세부 정보는 영어로 표시될 수 있습니다.'
    };
    let language = 'en', running = false, dirty = false, timer, apiDown = false, revision = 0, controller;
    const observer = new MutationObserver(records => {
        if (records.some(record => !(record.target.parentElement || record.target).closest?.(excluded))) schedule();
    });
    const observe = () => observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'placeholder', 'title'] });

    function entries() {
        const result = [];
        function capture(node, attribute) {
            const current = attribute ? node.getAttribute(attribute) : node.nodeValue;
            if (!current || !/\p{L}/u.test(current)) return;
            if (!originals.has(node)) originals.set(node, new Map());
            const saved = originals.get(node);
            if (!saved.has(attribute) || saved.get(attribute).rendered !== current) saved.set(attribute, { source: current, rendered: current });
            const state = saved.get(attribute), numbers = [];
            // Send text templates rather than order numbers, totals, or point balances.
            const text = state.source.trim().replace(/\d+(?:[.,]\d+)*/g, number => `{${numbers.push(number) - 1}}`);
            result.push({ node, attribute, current, state, text, numbers });
        }
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(excluded)) capture(walker.currentNode, null);
        document.querySelectorAll('[aria-label], [placeholder], [title]').forEach(node => {
            if (!node.closest(excluded)) for (const attribute of ['aria-label', 'placeholder', 'title']) capture(node, attribute);
        });
        return result;
    }
    function apply(list, target) {
        observer.disconnect();
        const decoder = document.createElement('textarea');
        for (const entry of list) {
            const { node, attribute, current, state, numbers, text } = entry;
            if (!node.isConnected || (attribute ? node.getAttribute(attribute) : node.nodeValue) !== current) continue;
            let value = state.source;
            if (target !== 'en') {
                const local = builtIn.translate(state.source.trim(), target);
                decoder.innerHTML = target === 'es' && !apiDown && cache.has(text) ? cache.get(text) : '';
                const translated = decoder.value;
                const valid = translated && numbers.every((_, index) => translated.includes(`{${index}}`));
                value = state.source.match(/^\s*/)[0] + (valid ? translated.replace(/\{(\d+)\}/g, (match, index) => numbers[index] ?? match) : local) + state.source.match(/\s*$/)[0];
            }
            state.rendered = value;
            if (attribute) node.setAttribute(attribute, value);
            else node.nodeValue = value; // Never insert provider output as page HTML.
        }
    }
    function schedule() {
        if (running) {
            dirty = true;
            apply(entries(), language);
            observe();
            return;
        }
        if (language === 'en') return;
        clearTimeout(timer);
        timer = setTimeout(() => translate(language, true), 80);
    }
    async function translate(target, background = false) {
        if (!Object.hasOwn(builtIn.languages, target)) return;
        clearTimeout(timer);
        controller?.abort();
        controller = new AbortController();
        const current = ++revision;
        if (!background) apiDown = false;
        document.documentElement.lang = language = target;
        status.lang = target;
        // Built-in labels appear immediately, including while the API is slow.
        apply(entries(), target);
        observe();
        status.textContent = target === 'en' ? '' : notices[target];
        if (target !== 'es' || apiDown) { running = false; return; }
        running = true;
        try {
            const missing = [...new Set(entries().map(entry => entry.text))].filter(text => !cache.has(text));
            const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]);
            while (missing.length) {
                const batch = []; let length = 0;
                while (missing.length && batch.length < 16 && length + missing[0].length <= 20000) {
                    const text = missing.shift(); batch.push(text); length += text.length;
                }
                if (!batch.length) throw new Error('Text too long');
                const response = await fetch('/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target, texts: batch }), signal });
                const result = await response.json();
                if (current !== revision) return;
                if (!response.ok || !Array.isArray(result.translations) || result.translations.length !== batch.length ||
                    result.translations.some((text, index) => typeof text !== 'string' || !text.trim() ||
                        [...batch[index].matchAll(/\{\d+\}/g)].some(match => !text.includes(match[0])))) throw new Error('Translation unavailable');
                result.translations.forEach((text, index) => cache.set(batch[index], text));
            }
            apply(entries(), target);
            status.textContent = '';
        } catch {
            if (current !== revision) return;
            apiDown = true;
            apply(entries(), target);
            status.textContent = notices[target];
        } finally {
            if (current === revision) {
                running = false; observe();
                if (dirty) { dirty = false; schedule(); }
            }
        }
    }
    picker.addEventListener('change', () => translate(picker.value));
    observe();
})();
