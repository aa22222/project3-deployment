const { drinkSizes } = require('./drink-sizes');
const { extraToppingRecipes } = require('./menu-toppings');
const units = value => Math.ceil(Number(value) * 1e6 - 1e-8);
const iceFractions = new Map([
    ['100% ice', 1], ['50% ice', 0.5], ['25% ice', 0.25], ['0% ice', 0], ['Hot', 0]
]);
const iceLevels = [...iceFractions.keys()];
const fullIcePortionKg = 0.1;

// Recipes describe a 12 oz serving. Supplies stay per item; optional toppings are fixed portions.
function stockPlan(recipe, inventory, customizations = [], quantity = 1) {
    const size = drinkSizes.find(size => customizations.includes(size.value));
    const scale = size?.value === 'Large (16 oz)' ? 4 / 3 : 1;
    const iceFraction = iceFractions.get(customizations.find(value => iceFractions.has(value)));
    const amounts = new Map();
    function add(ingredient, amount, name) {
        if (amount === 0) return;
        if (!ingredient) throw new Error(`${name} inventory is not configured.`);
        const id = Number(ingredient.inventory_item_id);
        const entry = amounts.get(id) || { id, name: ingredient.item_name, units: 0 };
        entry.units += units(amount * quantity);
        amounts.set(id, entry);
    }
    for (const ingredient of recipe) {
        if (size && /\bcups?$/i.test(ingredient.item_name)) continue;
        const fraction = ingredient.item_name === 'Ice' ? iceFraction ?? 1 : 1;
        add(ingredient, Number(ingredient.quantity_required) * (ingredient.item_type === 'supply' ? 1 : scale) * fraction);
    }
    if (iceFraction > 0 && !recipe.some(ingredient => ingredient.item_name === 'Ice')) {
        add(inventory.get('Ice'), fullIcePortionKg * scale * iceFraction, 'Ice');
    }
    if (size) add(inventory.get(size.inventoryItemName), 1, size.inventoryItemName);
    for (const name of customizations) {
        for (const [ingredient, amount] of Object.entries(extraToppingRecipes[name] || {})) add(inventory.get(ingredient), amount, ingredient);
    }
    return [...amounts.values()].map(entry => ({ id: entry.id, name: entry.name, quantity: entry.units / 1e6 }));
}

function stockAvailability(recipe, inventory, choices) {
    const sizes = drinkSizes.filter(size => choices.includes(size.value));
    const fits = customizations => {
        if (!recipe.length) return false;
        try { return stockPlan(recipe, inventory, customizations).every(item => units(inventory.get(item.name)?.quantity_in_stock || 0) >= units(item.quantity)); }
        catch { return false; }
    };
    // An iced drink can still be ordered without ice when stock runs low.
    const base = choices.includes('0% ice') ? ['0% ice'] : [];
    const availableSizes = sizes.filter(size => fits([...base, size.value])).map(size => size.value);
    const bases = sizes.length ? availableSizes.map(value => [...base, value]) : [base];
    return {
        available: sizes.length ? availableSizes.length > 0 : fits(base),
        availableSizes,
        unavailableToppings: Object.keys(extraToppingRecipes).filter(name => choices.includes(name) && !bases.some(base => fits([...base, name])))
    };
}
module.exports = { iceLevels, stockPlan, stockAvailability };
