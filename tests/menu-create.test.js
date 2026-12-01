const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

test('menu creation validates the recipe and saves it in the same transaction as the item', async t => {
    const calls = [];
    let missingIngredient = false;
    t.mock.method(pool, 'connect', async () => ({
        async query(sql, values) {
            calls.push({ sql, values });
            if (sql.startsWith('INSERT INTO menu_item ')) {
                return { rows: [{ menu_item_id: 24, item_name: values[0], current_price: '5.25', is_seasonal: true, section_id: values[3] }] };
            }
            if (sql.startsWith('INSERT INTO menu_item_ingredient') && missingIngredient) {
                throw Object.assign(new Error('private foreign key error'), { code: '23503' });
            }
        },
        release() { calls.push({ sql: 'RELEASE CONNECTION' }); }
    }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await pool.end();
    });
    const create = body => fetch(`http://127.0.0.1:${server.address().port}/api/menu`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: staffCookie() }, body: JSON.stringify(body)
    });
    const item = {
        name: '  Seasonal Tea  ', price: 5.25, isSeasonal: true, sectionId: 2,
        ingredients: [{ inventoryItemId: 1, quantity: 0.0125 }, { inventoryItemId: 8, quantity: 2 }]
    };
    for (const invalid of [
        { ingredients: [] }, { ingredients: [null] },
        { ingredients: [{ inventoryItemId: 1, quantity: 0.00001 }] },
        { ingredients: [item.ingredients[0], item.ingredients[0]] },
        { sectionId: 0 }, { price: 5.256 }
    ]) assert.equal((await create({ ...item, ...invalid })).status, 400);
    assert.deepEqual(calls, []);

    const saved = await create(item);
    assert.equal(saved.status, 201);
    assert.deepEqual(await saved.json(), { menu_item_id: 24, item_name: 'Seasonal Tea', current_price: '5.25', is_seasonal: true, section_id: 2 });
    assert.equal(calls[0].sql, 'BEGIN');
    assert.match(calls[1].sql, /LOCK TABLE menu_item/);
    assert.deepEqual(calls[2].values, ['Seasonal Tea', 5.25, true, 2]);
    assert.deepEqual(calls[3].values, [24, [1, 8], [0.0125, 2]]);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['COMMIT', 'RELEASE CONNECTION']);

    missingIngredient = true;
    const failed = await create(item);
    assert.equal(failed.status, 400);
    assert.match((await failed.json()).error, /ingredient is no longer available/);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['ROLLBACK', 'RELEASE CONNECTION']);
});
