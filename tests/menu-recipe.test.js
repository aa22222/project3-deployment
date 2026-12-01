const { test } = require('node:test');
const assert = require('node:assert/strict');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

test('staff can read and atomically replace a recipe; invalid, missing, and failed recipes preserve existing data', async t => {
    const calls = [];
    let missing = false, failInsert = false, empty = false;
    t.mock.method(pool, 'query', async (sql, values) => {
        calls.push({ sql, values });
        return { rows: missing ? [] : [{ item_name: 'Milk Tea', inventory_item_id: empty ? null : 5, quantity_required: '0.1250' }] };
    });
    t.mock.method(pool, 'connect', async () => ({
        async query(sql, values) {
            calls.push({ sql, values });
            if (sql.includes('FOR UPDATE')) return { rows: missing ? [] : [{ menu_item_id: 7 }] };
            if (sql.startsWith('INSERT') && failInsert) throw Object.assign(new Error('private database detail'), { code: failInsert === true ? '23503' : 'XX000' });
        },
        release() { calls.push({ sql: 'RELEASE' }); }
    }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(async () => { await new Promise(resolve => server.close(resolve)); await pool.end(); });
    const base = `http://127.0.0.1:${server.address().port}/api/menu`;
    const request = (method, ingredients, id = 7, authenticated = true) => fetch(`${base}/${id}/recipe`, {
        method, headers: { 'Content-Type': 'application/json', ...(authenticated ? { Cookie: staffCookie() } : {}) },
        body: method === 'GET' ? undefined : JSON.stringify({ ingredients })
    });
    assert.equal((await request('GET', null, 7, false)).status, 401);
    assert.equal((await request('PATCH', [], 7, false)).status, 401);
    for (const ingredients of [null, [], [null], [{ inventoryItemId: 1, quantity: 0 }],
        [{ inventoryItemId: 1, quantity: -1 }], [{ inventoryItemId: 1, quantity: 0.00001 }],
        [{ inventoryItemId: '1', quantity: 1 }], [{ inventoryItemId: 1, quantity: '1' }],
        [{ inventoryItemId: 1, quantity: 1 }, { inventoryItemId: 1, quantity: 2 }]]) {
        assert.equal((await request('PATCH', ingredients)).status, 400);
    }
    assert.equal((await request('GET', null, 'bad')).status, 400);
    assert.equal(calls.length, 0);
    const read = await request('GET');
    assert.equal(read.status, 200);
    assert.equal(read.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await read.json(), { menuItemId: 7, name: 'Milk Tea', ingredients: [{ inventoryItemId: 5, quantity: 0.125 }] });
    empty = true;
    assert.deepEqual((await (await request('GET')).json()).ingredients, []);
    empty = false;
    calls.length = 0;
    const ingredients = [{ inventoryItemId: 5, quantity: 0.025 }, { inventoryItemId: 8, quantity: 2 }];
    const saved = await request('PATCH', ingredients);
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { menuItemId: 7, ingredients });
    assert.equal(calls[0].sql, 'BEGIN');
    assert.match(calls[1].sql, /deleted_at IS NULL FOR UPDATE/);
    assert.deepEqual(calls[2].values, [7]);
    assert.deepEqual(calls[3].values, [7, [5, 8], [0.025, 2]]);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['COMMIT', 'RELEASE']);
    assert.ok(calls.every(call => !/UPDATE inventory_item|UPDATE order_item|UPDATE menu_item SET/.test(call.sql)));
    failInsert = true;
    const failed = await request('PATCH', ingredients);
    assert.equal(failed.status, 400);
    assert.doesNotMatch(await failed.text(), /private database/);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['ROLLBACK', 'RELEASE']);
    failInsert = 'database failure';
    const unavailable = await request('PATCH', ingredients);
    assert.equal(unavailable.status, 500);
    assert.doesNotMatch(await unavailable.text(), /private database/);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['ROLLBACK', 'RELEASE']);
    missing = true;
    assert.equal((await request('GET')).status, 404);
    calls.length = 0;
    assert.equal((await request('PATCH', ingredients)).status, 404);
    assert.deepEqual(calls.slice(-2).map(call => call.sql), ['ROLLBACK', 'RELEASE']);
    assert.equal(calls.some(call => call.sql.startsWith('DELETE')), false);
});
