module.exports = [
    { base: 'Wintermelon Tea', toppings: ['Milk Foam', 'Salted Cheese Foam'], variants: [
        'Wintermelon Tea with Milk Foam', 'Wintermelon Tea with Salted Cheese Foam',
        'Wintermelon Tea with Boba', 'Wintermelon Boba Tea'
    ] },
    { base: 'Classic Black Tea', toppings: ['Milk Foam', 'Salted Cheese Foam', 'Strawberry Milk Foam'], variants: [
        'Black Tea with Milk Foam', 'Black Tea with Salted Cheese Foam', 'Black Tea with Strawberry Milk Foam'
    ] },
    { base: 'Jasmine Green Tea', toppings: ['Milk Foam', 'Salted Cheese Foam', 'Strawberry Milk Foam'], variants: [
        'Jasmine Tea with Milk Foam', 'Jasmine Tea with Salted Cheese Foam', 'Jasmine Tea with Strawberry Milk Foam'
    ] },
    { base: 'Oolong Tea', toppings: ['Milk Foam', 'Salted Cheese Foam'], variants: [
        'Oolong Tea with Milk Foam', 'Oolong Tea with Salted Cheese Foam'
    ] },
    { base: 'Earl Grey Black Tea', toppings: ['Milk Foam'], variants: ['Earl Grey Tea with Milk Foam'] },
    { base: 'Roasted Black Tea', toppings: ['Salted Cheese Foam'], variants: ['Roasted Tea with Salted Cheese Foam'] },
    { base: 'Classic Milk Tea', toppings: ['Crystal Boba', 'Salted Cheese Foam', 'Puff Cream'], variants: [
        'Black Milk Tea with Grass Jelly', 'Black Milk Tea with Crystal Boba', 'Black Milk Tea with Two Pearls',
        'Black Milk Tea with Salted Cheese Foam', 'Boba Milk Tea with Puff Cream'
    ] },
    { base: 'Jasmine Milk Tea', toppings: ['Crystal Boba'], variants: [
        'Jasmine Milk Tea with Grass Jelly', 'Jasmine Milk Tea with Crystal Boba'
    ] },
    { base: 'Oolong Milk Tea', toppings: ['Crystal Boba'], variants: [
        'Oolong Milk Tea with Grass Jelly', 'Oolong Milk Tea with Crystal Boba', 'Oolong Pudding Milk Tea'
    ] },
    { base: 'Earl Grey Milk Tea', toppings: ['Crystal Boba'], variants: [
        'Earl Grey Milk Tea with Grass Jelly', 'Earl Grey Milk Tea with Crystal Boba', 'Earl Grey Pearl Milk Tea',
        'Earl Grey Milk Tea with Boba, Jelly and Pudding'
    ] },
    { base: 'Thai Milk Tea', toppings: [], variants: ['Thai Pearl Milk Tea'] },
    { base: 'Taro Milk Tea', toppings: [], variants: ['Taro Pearl Milk Tea'] },
    { base: 'Brown Sugar Milk Tea', toppings: ['Custard Foam'], variants: [
        'Brown Sugar Pearl Milk Tea', 'Brown Sugar Creme Brulee Milk Tea'
    ] },
    { base: 'Brown Sugar Boba Fresh Milk', toppings: [], variants: ['Brown Sugar Grass Jelly Boba Milk'] },
    { base: 'Chocolate Cookie Milk Tea', toppings: ['Tiramisu Cheese Foam', 'Puff Cream'], variants: [
        'Chocolate Cookie Milk Tea with Tiramisu Foam', 'Chocolate Cookie Puff Cream Milk Tea'
    ] },
    { base: 'Cocoa Fresh Milk', toppings: ['Salted Cheese Foam'], variants: ['Cocoa Milk with Salted Cheese Foam'] },
    { base: 'Strawberry Milk Drink', toppings: ['Custard Foam', 'Sakura Crystal Boba'], variants: [
        'Strawberry Creme Brulee Latte', 'Strawberry Milk with Sakura Pearls'
    ] },
    { base: 'Matcha Milk Tea', toppings: ['Salted Cheese Foam', 'Tiramisu Cheese Foam'], variants: [
        'Matcha Latte with Salted Cheese Foam', 'Matcha Latte with Tiramisu Foam'
    ] },
    { base: 'Mango Green Tea', toppings: ['Salted Cheese Foam'], variants: [
        'Mango Green Tea with Salted Cheese Foam', 'Mango Green Tea with Popping Boba'
    ] },
    { base: 'Passion Fruit Green Tea', toppings: [], variants: [
        'Passion Fruit Green Tea with Pearls and Lychee Jelly', 'Passion Fruit Green Tea with Pearls and Coconut Jelly'
    ] },
    { base: 'Peach Black Tea', toppings: ['Honey Jelly'], variants: ['Peach Black Tea with Honey Jelly'] },
    { base: 'Peach Green Tea', toppings: ['Honey Jelly'], variants: ['Peach Jasmine Tea with Honey Jelly'] },
    { base: 'Peach Oolong Tea', toppings: ['Honey Jelly'], variants: ['Peach Oolong Tea with Honey Jelly'] },
    { base: 'Kumquat Lemon Green Tea', toppings: [], variants: ['Kumquat Lemon Tea with Lychee Jelly'] },
    { base: 'Chocolate Cookie Slush', toppings: ['Puff Cream'], variants: [
        'Chocolate Cookie Pearl Slush', 'Chocolate Cookie Cream Smoothie'
    ] },
    { base: 'Taro Smoothie', toppings: [], variants: ['Taro Pudding Slush'] },
    { base: 'Mango Slush', toppings: ['Vanilla Ice Cream'], variants: ['Mango Ice Cream Slush'] },
    { base: 'Coffee Milk Tea', toppings: ['Coffee Jelly'], variants: [
        'Coffee Milk Tea with Pearls and Jellies', 'Coffee Jelly Milk Tea'
    ] },
    { base: 'Bubble Waffle', toppings: ['Boba'], variants: ['Boba Bubble Waffle'] },
    { base: 'Black Coffee', toppings: ['Milk Foam', 'Salted Cheese Foam'], variants: [
        'Black Coffee with Milk Foam', 'Coffee with Salted Cheese Foam'
    ], from: 'Coffee with Salted Cheese Foam', remove: 'Salted Cheese Foam', price: 5.95, section: 'Coffee & Espresso' },
    { base: 'Strawberry Matcha Latte', toppings: ['Milk Foam', 'Sakura Crystal Boba'], variants: [
        'Strawberry Matcha Cream Latte', 'Strawberry Matcha Latte with Sakura Pearls'
    ], from: 'Strawberry Matcha Cream Latte', remove: 'Milk Foam', price: 6.50 },
    { base: 'Chocolate Cookie Taro Smoothie', toppings: ['Puff Cream'], variants: [
        'Taro Cookie Cream Smoothie', 'Chocolate Cookie Taro Slush'
    ], from: 'Taro Cookie Cream Smoothie', remove: 'Puff Cream', price: 6.50, section: 'Slushes / Smoothies / Ice-Blended' }
];
