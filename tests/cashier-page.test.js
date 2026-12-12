const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

test('all order routes expose the shared editor and safely serialize menu data', async t => {
    t.mock.method(pool, 'query', async () => ({
        rows: [{ menu_item_id: 1, item_name: 'Jasmine Tea', current_price: '4.50', is_seasonal: true, ingredients: ['Black tea', 'Milk'] },
            { menu_item_id: 2, item_name: 'Mochi', current_price: '3.00', is_seasonal: false },
            { menu_item_id: 3, item_name: '</script><script>bad()</script>', current_price: '4.00' },
            { menu_item_id: 4, item_name: 'Chocolate Cookie Slush', current_price: '7.25', available: false },
            { menu_item_id: 5, item_name: 'Wintermelon Tea', current_price: '5.25', extra_toppings: ['Milk Foam', 'Salted Cheese Foam', 'Vanilla Ice Cream'] },
            { menu_item_id: 6, item_name: 'Bubble Waffle', current_price: '6.50', extra_toppings: ['Boba'] }]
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
    assert.match(html, /<span class="drink-name">Jasmine Tea<\/span>\s*<span class="price">\$4\.50<\/span>/);
    assert.match(html, /id="cart-empty" class="empty"[^>]*>Your order is empty/);
    assert.match(html, /<div id="cart-items" role="list" aria-label="Current order" hidden><\/div>/);
    assert.match(html, /id="cart-status" class="sr-only" role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /<label class="payment-label" for="payment-method">Payment method<\/label>/);
    assert.match(html, /id="notice" role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /<h2 tabindex="-1" id="receipt-title">Boba Shop<\/h2>/);
    assert.match(html, /<dialog id="drink-editor"/);
    assert.match(html, /<legend>Cup size<\/legend>[\s\S]*name="size" value="Regular \(12 oz\)" checked/);
    const toppings = ['Boba', 'Lychee Jelly', 'Mango Popping Boba', 'Pudding', 'Grass Jelly', 'Coconut Jelly', 'Vanilla Ice Cream'];
    const levels = {
        ice: ['100% ice', '50% ice', '25% ice', '0% ice', 'Hot'],
        sweetness: ['125% sweetness', '100% sweetness', '50% sweetness', '25% sweetness', '0% sweetness']
    };
    const sizes = [['Regular (12 oz)', 0], ['Large (16 oz)', 100]];
    const sizeOptions = sizes.map(([value]) => value);
    const options = [...toppings, ...Object.values(levels).flat(), ...sizeOptions];
    assert.ok(html.includes(`data-customizations="${options.join('|')}"`));
    assert.match(html, /data-name="Mochi"[^>]+data-customizations=""/);
    assert.doesNotMatch(html, /window\.prompt\(/);
    assert.doesNotMatch(html, /id="weather-data"/);
    for (const mode of ['cashier', 'kiosk', 'mobile']) {
        const page = mode === 'cashier' ? html : await (await fetch(`${base}/${mode}`)).text();
        assert.match(page, /id="rewards-contact" type="email"/);
        assert.doesNotMatch(page, /rewards-opt-in|rewards-texts|rewards-link|Change phone|Phone number or email/);
        const bootstrap = page.match(/<script type="application\/json" id="order-bootstrap">([^<]+)<\/script>/);
        assert.ok(bootstrap);
        const data = JSON.parse(bootstrap[1]);
        assert.equal(data.mode, mode);
        const heading = { cashier: 'Cashier', kiosk: 'Customer Kiosk', mobile: 'Mobile Ordering' }[mode];
        assert.equal(page.match(/<main>\s*<h1 class="sr-only">([^<]+)<\/h1>/)?.[1], heading);
        assert.match(page, /<nav aria-label="Skip links">\s*<a class="skip-link"/);
        assert.doesNotMatch(page, /action="\/logout"/);
        const prices = new Map(data.toppingPrices);
        for (const topping of [...toppings, 'Crystal Boba']) assert.equal(prices.get(topping), 99);
        assert.ok([...prices.keys()].every(name => !name.endsWith(' Foam')));
        assert.deepEqual(data.drinkLevels, levels);
        assert.deepEqual(data.drinkSizes, sizes);
        assert.deepEqual(data.menuItems[0].customizationOptions, options);
        assert.deepEqual(data.menuItems[1].customizationOptions, []);
        for (const name of toppings) assert.ok(page.includes(`name="topping" value="${name}" type="checkbox"`));
        for (const [name, values] of Object.entries(levels)) {
            for (const value of values) {
                assert.ok(page.includes(`name="${name}" value="${value}"${value === '100% ' + name ? ' checked' : ''}>`));
            }
        }
        assert.equal(data.menuItems[2].name, '</script><script>bad()</script>');
        assert.deepEqual(data.menuItems[3].customizationOptions, [...toppings, ...levels.sweetness, ...sizeOptions]);
        assert.deepEqual(data.menuItems[4].customizationOptions, options);
        assert.deepEqual(data.menuItems[5].customizationOptions, []);
        assert.match(page, /<button class="drink"[^>]*data-name="Chocolate Cookie Slush"[^>]* disabled>/);
        assert.match(page, /class="drink-stock-status">Sold out<\/span>/);
        assert.doesNotMatch(page, /<button class="drink"[^>]*aria-label=/);
        assert.match(page, /<span class="drink-add-icon" aria-hidden="true">\+<\/span>/);
        assert.match(page, /<script type="module" src="\/order-page.mjs"><\/script>/);
        assert.match(page, /<dialog id="drink-editor"/);
        if (mode === 'mobile') {
            assert.doesNotMatch(page, /class="order-items-scroll"/);
        } else {
            assert.match(page, /class="order-items-scroll"[\s\S]*?id="cart"[\s\S]*?id="rewards-panel"[\s\S]*?<\/details>\s*<\/div>\s*<div class="checkout">[\s\S]*?id="submit"/);
        }
        if (mode === 'cashier') {
            assert.doesNotMatch(page, /id="menu-search"|id="menu-results"|Find a menu item/);
            assert.doesNotMatch(page, /data-text-scale|data-display-contrast|id="page-language"/);
        } else {
            assert.match(page, /id="menu-search" type="search"/);
            assert.match(page, /id="menu-results"/);
            assert.match(page, /role="banner"[\s\S]*?id="page-language"/);
            assert.match(page, /class="assistant-widget" role="complementary" aria-label="Menu assistant"/);
            const pageBeforeDialogs = page.split('<dialog')[0];
            assert.match(pageBeforeDialogs, /id="page-language"/);
            assert.match(pageBeforeDialogs, /data-text-scale/);
            assert.match(pageBeforeDialogs, /data-display-contrast/);
            if (mode === 'kiosk') {
                for (const [dialog] of page.matchAll(/<dialog\b[\s\S]*?<\/dialog>/g)) {
                    assert.doesNotMatch(dialog, /data-text-scale|data-display-contrast|id="page-language"/);
                }
            } else {
                const receipt = page.match(/<dialog id="receipt"[^>]*>([\s\S]*?)<\/dialog>/)[1];
                assert.match(receipt, /data-text-scale/);
                assert.match(receipt, /data-display-contrast/);
            }
        }
        assert.match(page, /id="category-8">Shop favorites/);
        if (mode === 'kiosk') {
            assert.match(page, /<span class="drink-name">Jasmine Tea<\/span>\s*<span class="kiosk-seasonal-status">Seasonal<\/span>\s*<span class="price">\$4\.50<\/span>/);
            assert.match(page, /class="kiosk-seasonal-status">Seasonal<\/span>/);
            assert.match(page, /<span class="drink-name">Mochi<\/span>\s*<span class="price">\$3\.00<\/span>/);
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

test('checkout charges each topping per drink and saves all selected options', async t => {
    const inserts = [];
    const deductions = [];
    t.mock.method(pool, 'connect', async () => ({
        async query(sql, values) {
            if (sql.includes('FROM menu_item WHERE')) {
                return { rows: [{ menu_item_id: 1, item_name: 'Jasmine Tea', current_price: '4.50', extra_toppings: ['Crystal Boba', 'Milk Foam'] }] };
            }
            if (sql.includes('MAX(order_id)')) return { rows: [{ order_id: 1, order_item_id: 1 }] };
            if (/^INSERT INTO (customer_order|order_item)\(/.test(sql)) inserts.push(values);
            if (sql.includes('FROM menu_item_ingredient')) {
                return { rowCount: 1, rows: [{ inventory_item_id: 4, item_name: 'Tea leaves', item_type: 'ingredient', quantity_required: '1' }] };
            }
            if (sql.startsWith('SELECT inventory_item_id, item_name, item_type, quantity_in_stock FROM inventory_item')) {
                return { rows: [
                    { inventory_item_id: 4, item_name: 'Tea leaves', item_type: 'ingredient', quantity_in_stock: 100 },
                    { inventory_item_id: 5, item_name: 'Crystal Boba', quantity_in_stock: 100 },
                    { inventory_item_id: 6, item_name: 'Vanilla Ice Cream', quantity_in_stock: 100 },
                    { inventory_item_id: 7, item_name: 'Tapioca Pearls', quantity_in_stock: 100 },
                    { inventory_item_id: 8, item_name: '12 oz Cups', item_type: 'supply', quantity_in_stock: 100 },
                    { inventory_item_id: 9, item_name: '16 oz Cups', item_type: 'supply', quantity_in_stock: 100 },
                    { inventory_item_id: 10, item_name: 'Ice', item_type: 'ingredient', quantity_in_stock: 100 }
                ] };
            }
            if (sql.startsWith('UPDATE inventory_item')) deductions.push(values);
            return { rowCount: 1 };
        },
        release() {}
    }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));

    const submitOrder = customizations => fetch(`http://127.0.0.1:${server.address().port}/orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            paymentMethod: 'Cash',
            items: [{ menuItemId: 1, quantity: 2, customizations }]
        })
    });
    for (const customizations of [
        ['100% ice', '0% ice'], ['Hot', '0% ice'], ['100% sweetness', '25% sweetness'], ['Milk Foam'],
        ['Regular (12 oz)', 'Large (16 oz)'], []
    ]) {
        assert.equal((await submitOrder(customizations)).status, 400);
    }
    assert.deepEqual(inserts, []);

    const response = await submitOrder(['Crystal Boba', 'Boba', 'Vanilla Ice Cream', 'Hot', '0% sweetness', 'Regular (12 oz)']);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).subtotal, '14.94');
    assert.deepEqual(inserts, [[1, '14.94', 'Cash'], [1, 1, 1, 2, '7.47', 'Crystal Boba, Boba, Vanilla Ice Cream, Hot, 0% sweetness, Regular (12 oz)']]);
    assert.deepEqual(deductions, [[2, 4], [0.1, 5], [0.14, 6], [0.1, 7], [2, 8]]);

    inserts.length = 0;
    deductions.length = 0;
    const largeResponse = await submitOrder(['50% ice', 'Large (16 oz)']);
    assert.equal(largeResponse.status, 200);
    assert.equal((await largeResponse.json()).subtotal, '11.00');
    assert.deepEqual(inserts, [[1, '11.00', 'Cash'], [1, 1, 1, 2, '5.50', '50% ice, Large (16 oz)']]);
    assert.deepEqual(deductions, [[2.666667, 4], [2, 9], [0.133334, 10]]);
});
