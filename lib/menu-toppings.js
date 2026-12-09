const standardToppings = [
    'Boba', 'Lychee Jelly', 'Mango Popping Boba', 'Pudding', 'Grass Jelly', 'Coconut Jelly', 'Vanilla Ice Cream'
];

const extraToppingRecipes = {
    'Crystal Boba': { 'Crystal Boba': 0.05 },
    'Sakura Crystal Boba': { 'Sakura Crystal Boba': 0.05 },
    'Puff Cream': { 'Puff Cream': 0.05 },
    'Honey Jelly': { 'Honey Jelly': 0.04 },
    'Coffee Jelly': { 'Coffee Jelly': 0.04 },
    'Vanilla Ice Cream': { 'Vanilla Ice Cream': 0.07 }
};

const toppingPrices = new Map([...standardToppings, ...Object.keys(extraToppingRecipes)].map(name => [name, 99]));

module.exports = { standardToppings, toppingPrices, extraToppingRecipes };
