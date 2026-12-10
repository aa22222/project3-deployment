const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

test('manager menu renders and validates persisted edits', async t => {
    const item = { menu_item_id: 7, item_name: 'Milk <Tea>', current_price: '4.50', is_seasonal: false, section_id: 1 };
    const sections = new Map([
        [1, { section_id: 1, name: 'Milk Teas', description: 'Classic choices', display_order: 1 }],
        [2, { section_id: 2, name: 'Fruit Teas', description: '', display_order: 2 }]
    ]);
    const queries = [];
    let failure;
    let missing = false;
    let deleted = false;
    t.mock.method(pool, 'query', async (sql, values) => {
        queries.push({ sql, values });
        if (failure) throw failure;
        if (sql.startsWith('SELECT inventory_item_id, item_name, unit FROM inventory_item')) {
            return { rows: [{ inventory_item_id: 5, item_name: 'Tea leaves', unit: 'oz' }] };
        }
        if (sql.startsWith('UPDATE menu_item SET deleted_at')) {
            assert.match(sql, /section_id = NULL[\s\S]*deleted_at IS NULL/);
            if (deleted || values[0] !== item.menu_item_id) return { rowCount: 0 };
            deleted = true;
            return { rowCount: 1 };
        }
        if (sql.startsWith('UPDATE menu_item')) {
            if (missing) return { rows: [] };
            if (values[4] !== null && !sections.has(values[4])) {
                throw Object.assign(new Error('missing section'), { code: '23503', constraint: 'menu_item_section_fk' });
            }
            Object.assign(item, {
                item_name: values[0],
                current_price: values[1].toFixed(2),
                is_seasonal: values[2],
                section_id: values[4] ?? item.section_id
            });
            return { rows: [{ ...item }] };
        }
        if (sql.startsWith('INSERT INTO menu_section') || sql.startsWith('UPDATE menu_section')) {
            const [name, description, display_order, id] = values;
            const section_id = id ?? 3;
            if (id && !sections.has(id)) return { rows: [] };
            if ([...sections.values()].some(section => section.section_id !== id && section.name.toLowerCase() === name.toLowerCase())) {
                throw Object.assign(new Error('duplicate section'), { code: '23505' });
            }
            const section = { section_id, name, description, display_order };
            sections.set(section_id, section);
            return { rows: [section] };
        }
        if (sql.startsWith('DELETE FROM menu_section')) {
            if (item.section_id === values[0]) throw Object.assign(new Error('section in use'), { code: '23503' });
            return { rowCount: Number(sections.delete(values[0])) };
        }
        return { rows: [...sections.values()].map(section => ({
            section_id: section.section_id,
            section_name: section.name,
            section_description: section.description,
            display_order: section.display_order,
            ...(!deleted && section.section_id === item.section_id ? item : { menu_item_id: null })
        })) };
    });
    t.mock.method(console, 'error', () => {});
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await pool.end();
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = staffCookie();
    const update = (body, id = 7) => fetch(`${base}/api/menu/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body)
    });
    const sectionRequest = (method, id, body) => fetch(`${base}/api/menu/sections${id ? '/' + id : ''}`, {
        method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body)
    });

    const page = await fetch(`${base}/manager/menu`, { headers: { Cookie: cookie } });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const pageHtml = await page.text();
    assert.match(pageHtml, /Milk &lt;Tea&gt;/);
    assert.match(pageHtml, /name="isSeasonal" type="checkbox"/);
    assert.match(pageHtml, /id="menu-section-editor"/);
    assert.match(pageHtml, /name="sectionId" data-saved-section="1"/);
    assert.match(pageHtml, /<dialog id="add-item-dialog" aria-labelledby="add-item-title">/);
    assert.match(pageHtml, /<option value="5">Tea leaves \(oz\)<\/option>/);
    assert.match(pageHtml, /data-delete-menu-item aria-label="Delete Milk &lt;Tea&gt;"/);
    const queryCount = queries.length;
    for (const body of [
        { name: ' ', price: 4, isSeasonal: false },
        { name: 'Tea', price: -1, isSeasonal: false },
        { name: 'Tea', price: 1.123, isSeasonal: false },
        { name: 'Tea', price: '4', isSeasonal: false },
        { name: 'Tea', price: 1000000, isSeasonal: false },
        { name: 'x'.repeat(201), price: 4, isSeasonal: false },
        { name: 'Tea', price: 4, isSeasonal: 'true' },
        { name: 'Tea', price: 4, isSeasonal: false, sectionId: '1' },
        { name: 'Tea', price: 4 }
    ]) {
        assert.equal((await update(body)).status, 400);
    }
    assert.equal((await update({ name: 'Tea', price: 4, isSeasonal: false }, 'bad')).status, 400);
    assert.equal(queries.length, queryCount, 'invalid edits never reach the database');

    const saved = await update({ name: '  Jasmine Tea  ', price: 5.25, isSeasonal: true });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), {
        menu_item_id: 7,
        item_name: 'Jasmine Tea',
        current_price: '5.25',
        is_seasonal: true,
        section_id: 1
    });
    assert.deepEqual(queries.at(-1).values, ['Jasmine Tea', 5.25, true, 7, null]);
    assert.match(queries.at(-1).sql, /WHERE menu_item_id = \$4/);
    const cashier = await fetch(`${base}/cashier`, { headers: { Cookie: cookie } });
    assert.match(await cashier.text(), /data-name="Jasmine Tea" data-price="5.25"/);
    assert.equal((await update({ name: 'Free Tea', price: 0, isSeasonal: false })).status, 200);
    assert.equal((await sectionRequest('DELETE', 1)).status, 409);
    assert.equal((await sectionRequest('POST', null, { name: 'Bad', description: '', displayOrder: 0 })).status, 400);
    assert.equal((await sectionRequest('POST', null, { name: 'milk teas', description: '', displayOrder: 3 })).status, 409);
    const created = await sectionRequest('POST', null, { name: 'Seasonal Picks', description: 'For now', displayOrder: 3 });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).section_id, 3);
    assert.doesNotMatch(await (await fetch(`${base}/kiosk`)).text(), /Seasonal Picks/);
    const moved = await update({ name: 'Mochi Tea', price: 3, isSeasonal: false, sectionId: 3 });
    assert.equal((await moved.json()).section_id, 3);
    assert.equal((await sectionRequest('PATCH', 3, { name: 'Specials', description: 'Try these', displayOrder: 1 })).status, 200);
    const customerMenu = await (await fetch(`${base}/kiosk`)).text();
    assert.match(customerMenu, /href="#kiosk-category-3">Specials/);
    assert.match(customerMenu, /id="category-3">Specials[\s\S]*Try these[\s\S]*data-name="Mochi Tea"/);
    assert.doesNotMatch(customerMenu, /id="category-1"/);
    assert.equal((await sectionRequest('DELETE', 1)).status, 204);
    assert.equal((await update({ name: 'Tea', price: 4, isSeasonal: false, sectionId: 1 })).status, 400);

    missing = true;
    assert.equal((await update({ name: 'Tea', price: 4, isSeasonal: false })).status, 404);
    missing = false;
    failure = Object.assign(new Error('duplicate'), { code: '23505' });
    assert.equal((await update({ name: 'Tea', price: 4, isSeasonal: false })).status, 409);
    failure = new Error('database unavailable');
    const failedSave = await update({ name: 'Tea', price: 4, isSeasonal: false });
    assert.equal(failedSave.status, 500);
    assert.doesNotMatch(await failedSave.text(), /database unavailable/);
    const failedPage = await fetch(`${base}/manager/menu`, { headers: { Cookie: cookie } });
    assert.equal(failedPage.status, 500);
    assert.match(await failedPage.text(), /Could not load the menu/);

    failure = undefined;
    const remove = id => fetch(`${base}/api/menu/${id}`, { method: 'DELETE', headers: { Cookie: cookie } });
    assert.equal((await remove('bad')).status, 400);
    assert.equal((await remove(7)).status, 204);
    assert.equal((await remove(7)).status, 404);
    const updatedMenu = await (await fetch(`${base}/manager/menu`, { headers: { Cookie: cookie } })).text();
    assert.doesNotMatch(updatedMenu, /data-id="7"/);
});
