const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stockPlan, stockAvailability } = require('../lib/inventory');
const { extraToppingRecipes } = require('../lib/menu-toppings');
const { app, pool } = require('../index');
const { staffCookie } = require('./staff-cookie');

const items = [
    { inventory_item_id: 1, item_name: 'Milk', item_type: 'ingredient', quantity_in_stock: 10 },
    { inventory_item_id: 2, item_name: '12 oz Cups', item_type: 'supply', quantity_in_stock: 10 },
    { inventory_item_id: 3, item_name: '16 oz Cups', item_type: 'supply', quantity_in_stock: 10 },
    { inventory_item_id: 4, item_name: 'Napkins', item_type: 'supply', quantity_in_stock: 10 },
    ...Object.keys(Object.assign({}, ...Object.values(extraToppingRecipes))).map((name, i) => ({ inventory_item_id: i + 5, item_name: name, item_type: 'topping', quantity_in_stock: 10 }))
];
const inventory = new Map(items.map(item => [item.item_name, item]));
const recipe = [ { ...items[0], quantity_required: 0.3 }, { ...items[1], quantity_required: 1 }, { ...items[3], quantity_required: 1 } ];

test('size replaces recipe cups once, scales ingredients, retains supplies and precise small amounts', () => {
    const regular = stockPlan(recipe, inventory, ['Regular (12 oz)'], 2);
    assert.equal(regular.find(row => row.name === '12 oz Cups').quantity, 2);
    const large = stockPlan(recipe, inventory, ['Large (16 oz)'], 2);
    assert.equal(large.some(row => row.name === '12 oz Cups'), false);
    assert.equal(large.find(row => row.name === '16 oz Cups').quantity, 2);
    assert.equal(large.find(row => row.name === 'Milk').quantity, 0.8);
    assert.equal(large.find(row => row.name === 'Napkins').quantity, 2);
    assert.equal(stockPlan([{...items[0],quantity_required:0.0049}],inventory)[0].quantity,0.0049);
    for (const topping of Object.keys(extraToppingRecipes)) {
        const plan = stockPlan(recipe, inventory, ['Regular (12 oz)', topping], 2);
        for (const [ingredient, quantity] of Object.entries(extraToppingRecipes[topping])) assert.equal(plan.find(row => row.name === ingredient).quantity, quantity * 2);
    }
});

test('availability includes cups, size scaling and optional topping stock', () => {
    const stock = new Map(items.map(item => [item.item_name, {...item}]));
    stock.get('12 oz Cups').quantity_in_stock = 0;
    stock.get('Milk').quantity_in_stock = 0.35;
    const choices = ['Regular (12 oz)', 'Large (16 oz)', 'Boba'];
    assert.equal(stockAvailability(recipe, stock, choices).available, false);
    stock.get('Milk').quantity_in_stock = 10;
    stock.get('Tapioca Pearls').quantity_in_stock = 0;
    assert.deepEqual(stockAvailability(recipe, stock, choices), {available:true,availableSizes:['Large (16 oz)'],unavailableToppings:['Boba']});
    stock.get('16 oz Cups').quantity_in_stock = 0;
    assert.equal(stockAvailability(recipe, stock, choices).available,false);
});

test('ice levels scale the recipe or standard portion in kilograms', () => {
    const ice = { inventory_item_id: 99, item_name: 'Ice', item_type: 'ingredient', quantity_in_stock: 0 };
    const stock = new Map([...inventory, ['Ice', ice]]);
    const iceRecipe = [...recipe, { ...ice, quantity_required: 0.18 }];
    const iceUsed = (ingredients, choices, quantity = 1) =>
        stockPlan(ingredients, stock, choices, quantity).find(row => row.name === 'Ice')?.quantity ?? 0;

    assert.equal(iceUsed(recipe, ['Regular (12 oz)', '100% ice']), 0.1);
    assert.equal(iceUsed(recipe, ['Regular (12 oz)', '50% ice'], 2), 0.1);
    assert.equal(iceUsed(recipe, ['Large (16 oz)', '25% ice'], 3), 0.1);
    assert.equal(iceUsed(iceRecipe, ['Large (16 oz)', '25% ice']), 0.06);
    assert.equal(iceUsed(iceRecipe, ['Regular (12 oz)', '0% ice']), 0);
    assert.equal(iceUsed(iceRecipe, ['Regular (12 oz)', 'Hot']), 0);
    assert.equal(iceUsed(iceRecipe, ['Regular (12 oz)']), 0.18);
    assert.equal(stockAvailability(iceRecipe, stock, ['Regular (12 oz)', '0% ice']).available, true);
    assert.equal(stockAvailability(iceRecipe, stock, ['Regular (12 oz)']).available, false);
});

test('stock editing requires a matching version and supports six decimal places', async t => {
    let quantity = '10.000000', version = 2;
    t.mock.method(pool, 'query', async (sql, values) => {
        if (sql.startsWith('SELECT')) return { rows: [{ inventory_item_id:1,quantity_in_stock:quantity,stock_version:String(version),reorder_level:1 }] };
        assert.match(sql,/stock_version = \$3/);
        if (Number(values[2]) !== version) return { rows: [] };
        quantity = String(values[0]); version++;
        return {rows:[{inventory_item_id:1,quantity_in_stock:quantity,stock_version:String(version),reorder_level:1}]};
    });
    const server = app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve));
    t.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.end();});
    const patch=body=>fetch(`http://127.0.0.1:${server.address().port}/api/inventory/1`,{method:'PATCH',headers:{Cookie:staffCookie(),'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await patch({quantity:10})).status,409);
    assert.equal((await patch({quantity:10,version:'1'})).status,409);
    assert.equal(quantity,'10.000000');
    assert.equal((await patch({quantity:0.004901,version:'2'})).status,200);
    assert.equal(quantity,'0.004901');
    assert.equal((await patch({quantity:0.1,version:'2'})).status,409);
    assert.equal((await patch({quantity:0.0000001,version:'3'})).status,400);
});
