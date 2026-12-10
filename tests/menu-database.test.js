const { test } = require('node:test');
const assert = require('node:assert/strict');

test('mobile and kiosk render the complete PostgreSQL menu with saved sections, IDs, and prices', { skip: process.env.REWARDS_DB_TEST !== 'true' }, async () => {
    const { app, pool } = require('../index');
    let server;
    try {
        const { rows } = await pool.query(
            'SELECT i.menu_item_id, i.current_price, i.section_id, i.item_name, EXISTS (' +
            'SELECT 1 FROM menu_item_ingredient r JOIN inventory_item inv USING (inventory_item_id) ' +
            'WHERE r.menu_item_id = i.menu_item_id HAVING bool_and(inv.quantity_in_stock >= r.quantity_required)' +
            ') AS available FROM menu_item i JOIN menu_section s USING (section_id) WHERE i.deleted_at IS NULL ' +
            'ORDER BY s.display_order, s.section_id, available DESC, i.item_name'
        );
        const expectedSections = [...new Set(rows.map(row => row.section_id))];
        await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
        const base = `http://127.0.0.1:${server.address().port}`;
        const menus = [];
        for (const route of ['/kiosk', '/mobile']) {
            const response = await fetch(base + route);
            assert.equal(response.status, 200);
            const html = await response.text();
            const stock = await (await fetch(base + '/api/stock')).json();
            assert.equal((html.match(/class="drink-stock-status"/g) || []).length, stock.filter(item => !item.available).length);
            const sections = [...html.matchAll(/<section class="kiosk-menu-category" id="kiosk-category-(\d+)"[^>]*>([\s\S]*?)<\/section>/g)];
            assert.deepEqual(sections.map(match => Number(match[1])), expectedSections);
            for (const [, id, markup] of sections) {
                const itemIds = [...markup.matchAll(/class="drink"[^>]*data-id="(\d+)"/g)].map(match => Number(match[1]));
                // The kiosk intentionally merchandises seasonal items in a different order.
                assert.deepEqual([...itemIds].sort((a,b)=>a-b), rows.filter(row => row.section_id === Number(id)).map(row => row.menu_item_id).sort((a,b)=>a-b));
            }
            const items = [...html.matchAll(/class="drink"[^>]*data-id="([^"]+)"[^>]*data-name="[^"]*"[^>]*data-price="([^"]+)"/g)].map(match => ({ id: Number(match[1]), price: Number(match[2]) }));
            assert.deepEqual([...items].sort((a, b) => a.id - b.id), rows.map(row => ({ id: Number(row.menu_item_id), price: Number(row.current_price) })).sort((a, b) => a.id - b.id));
            menus.push([...items].sort((a,b)=>a.id-b.id));
            if (route === '/mobile') {
                const images = [...html.matchAll(/class="menu-image" src="([^"]+)"/g)];
                assert.equal(images.length + (html.match(/class="menu-image-placeholder/g) || []).length, rows.length);
                for (const [, imageUrl] of images) {
                    const image = await fetch(base + imageUrl);
                    assert.equal(image.status, 200);
                    assert.match(image.headers.get('content-type'), /^image\//);
                    await image.arrayBuffer();
                }
            }
        }
        assert.deepEqual(menus[0], menus[1]);
        console.log(`Verified ${rows.length} real menu items on kiosk and mobile`);
    } finally {
        if (server) await new Promise(resolve => server.close(resolve));
        await pool.end();
    }
});
