const { drinkSizes } = require('./drink-sizes');
const { extraToppingRecipes } = require('./menu-toppings');
const units = value => Math.ceil(Number(value) * 1e6 - 1e-8);

// Recipes describe a 12 oz serving. Supplies stay per item; optional toppings are fixed portions.
function stockPlan(recipe, inventory, customizations = [], quantity = 1) {
    const size = drinkSizes.find(size => customizations.includes(size.value));
    const scale = size?.value === 'Large (16 oz)' ? 4 / 3 : 1;
    const amounts = new Map();
    function add(ingredient, amount) {
        if (!ingredient) throw new Error('A selected cup or topping inventory is not configured.');
        const id = Number(ingredient.inventory_item_id);
        const entry = amounts.get(id) || { id, name: ingredient.item_name, units: 0 };
        entry.units += units(amount * quantity);
        amounts.set(id, entry);
    }
    for (const ingredient of recipe) {
        if (size && /\bcups?$/i.test(ingredient.item_name)) continue;
        add(ingredient, Number(ingredient.quantity_required) * (ingredient.item_type === 'supply' ? 1 : scale));
    }
    if (size) add(inventory.get(size.inventoryItemName), 1);
    for (const name of customizations) {
        for (const [ingredient, amount] of Object.entries(extraToppingRecipes[name] || {})) add(inventory.get(ingredient), amount);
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
    const availableSizes = sizes.filter(size => fits([size.value])).map(size => size.value);
    const bases = sizes.length ? availableSizes.map(value => [value]) : [[]];
    return {
        available: sizes.length ? availableSizes.length > 0 : fits([]),
        availableSizes,
        unavailableToppings: Object.keys(extraToppingRecipes).filter(name => choices.includes(name) && !bases.some(base => fits([...base, name])))
    };
}
module.exports = { stockPlan, stockAvailability };
