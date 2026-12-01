(() => {
    const storageKey = 'boba.a11y.v1';
    const defaults = { version: 1, textScale: 100, contrast: 'default' };
    const scales = [100, 125, 150, 200];
    const root = document.documentElement;
    let preferences = defaults;

    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (saved?.version === defaults.version) {
            preferences = {
                version: defaults.version,
                textScale: scales.includes(saved.textScale) ? saved.textScale : defaults.textScale,
                contrast: saved.contrast === 'high' ? 'high' : defaults.contrast
            };
        }
    } catch {}

    function apply() {
        root.dataset.textScale = preferences.textScale;
        root.dataset.contrast = preferences.contrast;
    }

    function syncControls() {
        document.querySelectorAll('select[data-text-scale]').forEach(select => select.value = preferences.textScale);
        document.querySelectorAll('[data-display-contrast]').forEach(button => button.setAttribute('aria-pressed', String(preferences.contrast === 'high')));
    }

    function update(changes) {
        preferences = { ...preferences, ...changes };
        apply();
        syncControls();
        try { localStorage.setItem(storageKey, JSON.stringify(preferences)); } catch {}
    }

    apply();
    document.addEventListener('DOMContentLoaded', syncControls);
    document.addEventListener('change', event => {
        const target = event.target;
        if (target.matches('select[data-text-scale]') && scales.includes(Number(target.value))) {
            update({ textScale: Number(target.value) });
        }
    });
    document.addEventListener('click', event => {
        const contrast = event.target.closest('[data-display-contrast]');
        if (contrast) {
            update({ contrast: preferences.contrast === 'high' ? 'default' : 'high' });
            return;
        }
        const reset = event.target.closest('[data-display-reset]');
        if (reset) {
            update(defaults);
            const status = reset.closest('.display-preferences').querySelector('[data-display-status]');
            status.textContent = '';
            requestAnimationFrame(() => { status.textContent = 'Display preferences reset.'; });
        }
        const skip = event.target.closest('.skip-link');
        if (skip) document.getElementById(skip.hash.slice(1))?.focus({ preventScroll: true });
    });
})();
