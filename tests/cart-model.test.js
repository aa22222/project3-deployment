const { test } = require('node:test');
const assert = require('node:assert/strict');

const model = import('../public/cart-model.mjs');
const levelOptions = [['100% ice', '50% ice', '25% ice', '0% ice'], ['100% sweetness', '50% sweetness', '25% sweetness', '0% sweetness']];
const tea = {
    menuItemId: 1, name: 'Classic Milk Tea', basePriceCents: 499, quantity: 2, customizations: [],
    customizationOptions: ['Boba', 'Grass Jelly', ...levelOptions.flat()],
    toppingPrices: new Map([['Boba', 99], ['Grass Jelly', 99]]), levelOptions
};

test('partial edit charges for every selected topping on the changed drink', async () => {
    const { createCart, addLine, editSubset, getTotalCents } = await model;
    const original = addLine(createCart(), tea);
    const changed = editSubset(original.state, original.lineId, 1, ['Grass Jelly', 'Boba']);
    assert.deepEqual(changed.state.lines.map(line => [line.lineId, line.quantity, line.customizations]), [
        [original.lineId, 1, []], [changed.lineId, 1, ['Boba', 'Grass Jelly']]
    ]);
    assert.equal(getTotalCents(changed.state), 1196);
    assert.equal(original.state.lines[0].quantity, 2);
});

test('whole edits retain identity, equivalent subset edits leave state intact, and undo restores a duplicate', async () => {
    const { createCart, addLine, editWholeLine, editSubset, changeQuantity, undoRemove } = await model;
    const first = addLine(createCart(), tea);
    const second = addLine(first.state, tea);
    const edit = editWholeLine(second.state, second.lineId, { quantity: 1, customizations: ['25% ice', '100% sweetness'] });
    assert.equal(edit.lineId, second.lineId);
    assert.equal(edit.state.lines[0], first.state.lines[0]);
    assert.equal(editSubset(edit.state, second.lineId, 1, ['100% sweetness', '25% ice']).state, edit.state);
    const removed = changeQuantity(edit.state, second.lineId, -1);
    assert.deepEqual(undoRemove(removed.state).state, edit.state);
});

test('invalid edits are atomic and payload contains canonical values only', async () => {
    const { createCart, addLine, editSubset, editWholeLine, buildOrderPayload, parsePriceCents } = await model;
    const added = addLine(createCart(), { ...tea, customizations: ['Boba', '50% ice', '0% sweetness'] });
    for (const quantity of ['', 0, -1, 1.5, 1001]) {
        assert.equal(editWholeLine(added.state, added.lineId, { quantity, customizations: [] }).state, added.state);
    }
    assert.equal(editSubset(added.state, added.lineId, 3, []).error, 'quantity');
    assert.equal(editSubset(added.state, added.lineId, 1, ['50% ice', '25% ice']).error, 'options');
    assert.equal(editSubset(added.state, added.lineId, 1, ['50% sweetness', '0% sweetness']).error, 'options');
    assert.equal(editSubset(added.state, 'missing', 1, []).error, 'missingLine');
    assert.equal(parsePriceCents('4.99'), 499);
    for (const price of ['', '-1', '1.234', '1e2', 'NaN']) assert.equal(parsePriceCents(price), null);
    assert.deepEqual(buildOrderPayload(added.state, 'Card'), {
        paymentMethod: 'Card', items: [{ menuItemId: 1, quantity: 2, customizations: ['Boba', '50% ice', '0% sweetness'] }]
    });
});

test('drink sizes are required and the large size adds one dollar per drink', async () => {
    const { createCart, addLine, unitCents, buildOrderPayload } = await model;
    const sizedTea = {
        ...tea,
        sizeOptions: ['Regular (12 oz)', 'Large (16 oz)'],
        drinkSizePrices: new Map([['Regular (12 oz)', 0], ['Large (16 oz)', 100]]),
        customizationOptions: [...tea.customizationOptions, 'Regular (12 oz)', 'Large (16 oz)']
    };
    assert.equal(addLine(createCart(), sizedTea).error, 'options');
    const regular = addLine(createCart(), { ...sizedTea, customizations: ['Regular (12 oz)'] });
    const large = addLine(createCart(), { ...sizedTea, customizations: ['Large (16 oz)'] });
    assert.equal(unitCents(regular.state.lines[0]), 499);
    assert.equal(unitCents(large.state.lines[0]), 599);
    assert.deepEqual(buildOrderPayload(large.state, 'Card').items[0].customizations, ['Large (16 oz)']);
});
