const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

test('all order routes expose the shared editor and safely serialize menu data', async t => {
    t.mock.method(pool, 'query', async () => ({
        rows: [{ menu_item_id: 1, item_name: 'Jasmine Tea', current_price: '4.50', is_seasonal: true, ingredients: ['Black tea', 'Milk'] },
            { menu_item_id: 2, item_name: 'Mochi', current_price: '3.00', is_seasonal: false },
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
    const response = await fetch(`${base}/cashier`, { headers: { Cookie: staffCookie() } });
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
        if (mode === 'kiosk') {
            assert.match(page, /aria-label="Add Jasmine Tea for \$4\.50, seasonal item"/);
            assert.match(page, /class="kiosk-seasonal-status">Seasonal<\/span>/);
            assert.match(page, /aria-label="Add Mochi for \$3\.00"/);
            assert.equal((page.match(/class="kiosk-seasonal-status"/g) || []).length, 1);
            assert.doesNotMatch(page, /Not seasonal|not a seasonal item/);
            assert.match(page, /<summary>Ingredients<\/summary>/);
            assert.match(page, /<li>Black tea<\/li>[\s\S]*<li>Milk<\/li>/);
            assert.match(page, /Ingredient information is not available for this item/);
            assert.match(page, /Ask staff about allergens/);
        } else {
            assert.doesNotMatch(page, /kiosk-seasonal-status/);
            assert.doesNotMatch(page, /kiosk-ingredients/);
        }
        if (mode !== 'cashier') assert.match(page, /href="#kiosk-category-8"/);
    }
});
