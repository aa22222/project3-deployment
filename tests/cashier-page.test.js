const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');

test('all order routes expose the shared editor and safely serialize menu data', async t => {
    t.mock.method(pool, 'query', async () => ({
        rows: [{ menu_item_id: 1, item_name: 'Jasmine Tea', current_price: '4.50' },
            { menu_item_id: 2, item_name: 'Mochi', current_price: '3.00' },
            { menu_item_id: 3, item_name: '</script><script>bad()</script>', current_price: '4.00' }]
            .map(item => ({ ...item, section_id: 8, section_name: 'Shop favorites', display_order: 1 }))
    }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await pool.end();
    });

    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/cashier`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<a class="skip-link" href="#menu-heading">Skip to menu<\/a>/);
    assert.match(html, /<h2 tabindex="-1" id="menu-heading">Menu<\/h2>/);
    assert.match(html, /aria-label="Add Jasmine Tea for \$4\.50"/);
    assert.match(html, /<div id="cart" role="list" aria-label="Current order"><\/div>/);
    assert.match(html, /id="cart-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /<label class="payment-label" for="payment-method">Payment method<\/label>/);
    assert.match(html, /id="notice" role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /<h2 tabindex="-1" id="receipt-title">Boba Shop<\/h2>/);
    assert.match(html, /<dialog id="drink-editor"/);
    assert.match(html, /data-name="Jasmine Tea"[^>]+data-customizations="Boba\|Less ice\|More ice\|Less sweet"/);
    assert.match(html, /data-name="Mochi"[^>]+data-customizations=""/);
    assert.doesNotMatch(html, /window\.prompt\(/);
    assert.doesNotMatch(html, /id="weather-data"/);
    for (const mode of ['cashier', 'kiosk', 'mobile']) {
        const page = mode === 'cashier' ? html : await (await fetch(`${base}/${mode}`)).text();
        const bootstrap = page.match(/<script type="application\/json" id="order-bootstrap">([^<]+)<\/script>/);
        assert.ok(bootstrap);
        const data = JSON.parse(bootstrap[1]);
        assert.equal(data.mode, mode);
        assert.equal(data.menuItems[2].name, '</script><script>bad()</script>');
        assert.match(page, /<script type="module" src="\/order-page.mjs"><\/script>/);
        assert.match(page, /<dialog id="drink-editor"/);
        assert.match(page, /id="menu-search" type="search"/);
        assert.match(page, /id="category-8">Shop favorites/);
        if (mode !== 'cashier') assert.match(page, /href="#kiosk-category-8"/);
    }
});
