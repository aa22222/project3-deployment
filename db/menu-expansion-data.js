// Shop recipes and prices for comparable products from the researched menus.
// Liquid quantities are liters, dry ingredients and prepared toppings are kilograms.
const black = { 'Black Tea': 0.30 };
const green = { 'Jasmine Green Tea': 0.30 };
const oolong = { 'Oolong Tea': 0.30 };
const earlGrey = { 'Earl Grey Tea': 0.30 };
const thai = { 'Thai Tea Mix': 0.02, Water: 0.30 };
const milk = { Milk: 0.15 };
const freshMilk = { Milk: 0.25 };
const milkTea = { 'Black Tea': 0.20, ...milk };
const greenMilkTea = { 'Jasmine Green Tea': 0.20, ...milk };
const oolongMilkTea = { 'Oolong Tea': 0.20, ...milk };
const earlGreyMilkTea = { 'Earl Grey Tea': 0.20, ...milk };
const thaiMilkTea = { ...thai, Water: 0.15, ...milk };
const boba = { 'Tapioca Pearls': 0.05 };
const crystalBoba = { 'Crystal Boba': 0.05 };
const grassJelly = { 'Grass Jelly': 0.04 };
const lycheeJelly = { 'Lychee Jelly': 0.04 };
const aiyuJelly = { 'Aiyu Jelly': 0.04 };
const pudding = { 'Egg Pudding': 0.04 };
const custardFoam = { 'Custard Foam': 0.05 };
const cheeseFoam = { 'Salted Cheese Foam': 0.05 };
const milkFoam = { 'Milk Foam': 0.05 };
const puffCream = { 'Puff Cream': 0.05 };
const matcha = { 'Matcha Powder': 0.01 };
const taro = { 'Taro Powder': 0.03 };
const ube = { 'Ube Puree': 0.05 };
const brownSugar = { 'Brown Sugar Syrup': 0.03 };
const honey = { Honey: 0.025 };
const caramel = { 'Caramel Syrup': 0.03 };
const cocoa = { 'Cocoa Powder': 0.02 };
const cookie = { 'Chocolate Cookie Crumbs': 0.04 };
const redBean = { 'Sweet Red Beans': 0.05 };
const coffee = { Espresso: 0.06 };
const coconut = { 'Coconut Cream': 0.04 };
const honeydew = { 'Honeydew Puree': 0.05 };
const strawberry = { 'Strawberry Puree': 0.05 };
const mango = { 'Mango Puree': 0.05 };
const peach = { 'Peach Syrup': 0.04 };
const lychee = { 'Lychee Syrup': 0.04 };
const passionFruit = { 'Passion Fruit Syrup': 0.04 };
const wintermelon = { 'Wintermelon Syrup': 0.04 };
const lemon = { 'Lemon Juice': 0.025 };
const dragonFruit = { 'Dragon Fruit Puree': 0.05 };
const pineapple = { 'Pineapple Juice': 0.06 };
const grapefruit = { 'Grapefruit Juice': 0.06 };
const kiwi = { 'Kiwi Puree': 0.05 };
const orange = { 'Orange Juice': 0.06 };
const culturedMilk = { 'Cultured Milk Drink': 0.10 };
const aloe = { 'Aloe Vera': 0.04 };
const iceCream = { 'Vanilla Ice Cream': 0.07 };
const lemonade = { ...lemon, Water: 0.26, 'Cane Syrup': 0.025 };
const sparklingLemonade = { ...lemon, 'Sparkling Water': 0.26, 'Cane Syrup': 0.025 };
const fruitSlush = { Water: 0.16, Ice: 0.1, 'Cane Syrup': 0.03 };
const smoothie = { ...milk, Ice: 0.1, 'Smoothie Base': 0.04 };
const mojito = { 'Jasmine Green Tea': 0.25, 'Lime Juice': 0.025, Mint: 0.01, 'Cane Syrup': 0.025 };
const waffle = { 'Bubble Waffle Batter': 0.12, Napkins: 1 };
const drinkSupplies = { 'Wide Straws': 1, 'Sealing Film': 1, Napkins: 1 };

const classics = 'Classic Teas';
const milkTeas = 'Milk Teas / Classic Milk Teas';
const lattes = 'Fresh Milk / Latte Series';
const fruitTeas = 'Fruit Teas / Flavored Teas';
const blended = 'Slushes / Smoothies / Ice-Blended';
const specialty = 'Signature / Specialty Drinks';
const coffeeSection = 'Coffee & Espresso';
const snacks = 'Snacks & Bites';
const seasonalSection = 'Seasonal';

const sections = [
    [classics, 'Brewed black, green and oolong teas, plus traditional tea-shop favorites.', 4.95, [
        ['Oolong Tea', { 'Oolong Tea': 0.35 }, 4.50],
        ['Earl Grey Black Tea', { 'Earl Grey Tea': 0.35 }, 4.75],
        ['Assam Thai Tea', { ...thai, 'Black Tea': 0.08 }],
        ['Roasted Black Tea', { 'Roasted Black Tea': 0.35 }, 4.75],
        ['Honey Black Tea', { ...black, ...honey }],
        ['Honey Green Tea', { ...green, ...honey }],
        ['Honey Oolong Tea', { ...oolong, ...honey }],
        ['Honey Thai Tea', { ...thai, ...honey }],
        ['Longan Honey Tea', { 'Longan Honey': 0.03, Water: 0.30 }],
        ['Wintermelon Green Tea', { ...green, ...wintermelon }, 5.25],
        ['Wintermelon Oolong Tea', { ...oolong, ...wintermelon }, 5.25]
    ]],
    [milkTeas, 'Classic milk teas and flavored favorites.', 6.25, [
        ['Earl Grey Milk Tea', earlGreyMilkTea],
        ['Honey Pearl Milk Tea', { ...milkTea, ...honey, ...boba }],
        ['Honey Jasmine Pearl Milk Tea', { ...greenMilkTea, ...honey, ...boba }],
        ['Honey Oolong Pearl Milk Tea', { ...oolongMilkTea, ...honey, ...boba }],
        ['Honey Thai Milk Tea', { ...thaiMilkTea, ...honey }],
        ['Thai Pearl Milk Tea', { ...thaiMilkTea, ...boba }],
        ['Taro Black Milk Tea', { ...milkTea, ...taro }],
        ['Taro Pearl Milk Tea', { ...greenMilkTea, ...taro, ...boba }],
        ['Coconut Pearl Milk Tea', { ...milkTea, ...coconut, ...boba }],
        ['Coconut Jasmine Pearl Milk Tea', { ...greenMilkTea, ...coconut, ...boba }],
        ['Hokkaido Toffee Pearl Milk Tea', { ...milkTea, 'Toffee Syrup': 0.03, ...boba }, 6.75],
        ['Wintermelon Jasmine Milk Tea', { ...greenMilkTea, ...wintermelon }],
        ['Strawberry Black Milk Tea', { ...milkTea, ...strawberry }],
        ['Strawberry Jasmine Milk Tea', { ...greenMilkTea, ...strawberry }],
        ['Mango Jasmine Milk Tea', { ...greenMilkTea, ...mango }],
        ['Caramel Black Milk Tea', { ...milkTea, ...caramel }],
        ['Brown Sugar Oolong Milk Tea', { ...oolongMilkTea, ...brownSugar }, 6.75],
        ['Honeydew Milk Tea', { ...greenMilkTea, ...honeydew }],
        ['Purple Sweet Potato Milk Tea', { ...milkTea, 'Purple Sweet Potato Puree': 0.05 }],
        ['Chocolate Cookie Milk Tea', { ...milkTea, ...cookie }, 6.50],
        ['Brown Sugar Pearl Milk Tea', { ...milkTea, ...brownSugar, ...boba }, 6.75],
        ['Black Milk Tea with Grass Jelly', { ...milkTea, ...grassJelly }],
        ['Jasmine Milk Tea with Grass Jelly', { ...greenMilkTea, ...grassJelly }],
        ['Oolong Milk Tea with Grass Jelly', { ...oolongMilkTea, ...grassJelly }],
        ['Earl Grey Milk Tea with Grass Jelly', { ...earlGreyMilkTea, ...grassJelly }],
        ['Black Milk Tea with Crystal Boba', { ...milkTea, ...crystalBoba }],
        ['Jasmine Milk Tea with Crystal Boba', { ...greenMilkTea, ...crystalBoba }],
        ['Oolong Milk Tea with Crystal Boba', { ...oolongMilkTea, ...crystalBoba }],
        ['Earl Grey Milk Tea with Crystal Boba', { ...earlGreyMilkTea, ...crystalBoba }],
        ['Earl Grey Pearl Milk Tea', { ...earlGreyMilkTea, ...boba }],
        ['Oolong Pudding Milk Tea', { ...oolongMilkTea, ...pudding }]
    ]],
    [lattes, 'Fresh milk drinks and tea lattes.', 6.50, [
        ['Black Tea Latte', { ...black, ...milk }],
        ['Jasmine Tea Latte', { ...green, ...milk }],
        ['Oolong Tea Latte', { ...oolong, ...milk }],
        ['Thai Tea Latte', { ...thai, ...milk }],
        ['Wintermelon Fresh Milk', { ...freshMilk, ...wintermelon }],
        ['Cocoa Fresh Milk', { ...freshMilk, ...cocoa }],
        ['Fresh Taro Milk', { ...freshMilk, 'Taro Puree': 0.07 }],
        ['Taro Milk Drink', { ...freshMilk, ...taro }],
        ['Strawberry Milk Drink', { ...freshMilk, ...strawberry }],
        ['Taro Red Bean Milk Drink', { ...freshMilk, ...taro, ...redBean }],
        ['Strawberry Taro Milk Drink', { ...freshMilk, ...strawberry, ...taro }],
        ['Matcha Red Bean Latte', { ...freshMilk, ...matcha, ...redBean }],
        ['Brown Sugar Boba Fresh Milk', { ...freshMilk, ...brownSugar, ...boba }, 6.95],
        ['Brown Sugar Roasted Milk Tea', { 'Roasted Black Tea': 0.20, ...milk, ...brownSugar, ...boba }, 6.95],
        ['Mango Coconut Milk Drink', { ...freshMilk, ...mango, ...coconut }]
    ]],
    [fruitTeas, 'Fruit teas, lemonades and chilled refreshers.', 6.25, [
        ['Peach Green Tea', { ...green, ...peach }],
        ['Peach Black Tea', { ...black, ...peach }],
        ['Passion Fruit Black Tea', { ...black, ...passionFruit }],
        ['Strawberry Black Tea', { ...black, ...strawberry }],
        ['Lychee Green Tea', { ...green, ...lychee }],
        ['Lychee Oolong Tea', { ...oolong, ...lychee }],
        ['Mango Black Tea', { ...black, ...mango }],
        ['Pineapple Green Tea', { ...green, ...pineapple }],
        ['Pineapple Black Tea', { ...black, ...pineapple }],
        ['Kiwi Green Tea', { ...green, ...kiwi }],
        ['Kiwi Black Tea', { ...black, ...kiwi }],
        ['Grapefruit Jasmine Tea', { ...green, ...grapefruit }],
        ['Grapefruit Black Tea', { ...black, ...grapefruit }],
        ['Orange Green Tea', { ...green, ...orange }],
        ['Hibiscus Green Tea', { ...green, 'Hibiscus Concentrate': 0.04 }],
        ['Honey Lemonade', { ...lemon, ...honey, Water: 0.26 }],
        ['Strawberry Lemonade', { ...lemonade, ...strawberry }],
        ['Strawberry Lemon Green Tea', { ...green, ...lemon, ...strawberry }],
        ['Rosehip Lemonade', { ...lemonade, 'Rosehip Syrup': 0.03 }],
        ['Lychee Fruit Punch', { Water: 0.25, ...lychee, ...lemon, 'Cane Syrup': 0.02 }],
        ['Lemon Jasmine Tea', { ...green, ...lemon }],
        ['Lemon Black Tea', { ...black, ...lemon }],
        ['Honey Lemon Jasmine Tea', { ...green, ...lemon, ...honey }],
        ['Kumquat Lemon Green Tea', { ...green, ...lemon, 'Kumquat Syrup': 0.04 }],
        ['Strawberry Sparkling Lemonade', { ...sparklingLemonade, ...strawberry }],
        ['Dragon Fruit Sparkling Lemonade', { ...sparklingLemonade, ...dragonFruit }],
        ['Mango Passion Fruit Green Tea', { ...green, ...mango, ...passionFruit }, 6.75],
        ['Tropical Mixed Fruit Tea', { ...green, ...pineapple, ...passionFruit, ...orange }, 6.75],
        ['Pennywort Juice', { 'Pennywort Juice': 0.30 }],
        ['Coconut Sugarcane Juice', { 'Sugarcane Juice': 0.23, 'Coconut Water': 0.08 }],
        ['Cultured Milk Green Tea', { ...green, ...culturedMilk }],
        ['Grapefruit Cultured Milk Drink', { ...culturedMilk, ...grapefruit, Water: 0.16 }],
        ['Passion Fruit Cultured Milk Drink', { ...culturedMilk, ...passionFruit, Water: 0.16 }],
        ['Lemon Aloe Cultured Milk Drink', { ...culturedMilk, ...lemon, ...aloe, Water: 0.17 }],
        ['Lime Mint Green Tea', mojito],
        ['Strawberry Mint Green Tea', { ...mojito, ...strawberry }],
        ['Mango Mint Green Tea', { ...mojito, ...mango }],
        ['Peach Mint Green Tea', { ...mojito, ...peach }]
    ]],
    [blended, 'Blended fruit slushes, creamy smoothies and frozen tea drinks.', 7.25, [
        ['Mango Slush', { ...fruitSlush, 'Mango Puree': 0.08 }],
        ['Taro Ice Blended Slush', { ...fruitSlush, 'Non-Dairy Creamer': 0.03, ...taro }],
        ['Passion Fruit Slush', { ...fruitSlush, ...passionFruit }],
        ['Matcha Slush', { ...smoothie, ...matcha }],
        ['Strawberry Milk Slush', { ...fruitSlush, ...strawberry, 'Non-Dairy Creamer': 0.03 }],
        ['Pineapple Coconut Slush', { ...fruitSlush, ...pineapple, ...coconut }],
        ['Lemon Slush', { ...fruitSlush, ...lemon }],
        ['Cultured Milk Lemon Slush', { ...fruitSlush, ...lemon, ...culturedMilk }],
        ['Mango Lemon Slush', { ...fruitSlush, ...lemon, ...mango }],
        ['Grapefruit Lemon Slush', { ...fruitSlush, ...lemon, ...grapefruit }],
        ['Dragon Fruit Lemon Slush', { ...fruitSlush, ...lemon, ...dragonFruit }],
        ['Mango Cultured Milk Smoothie', { ...smoothie, ...mango, ...culturedMilk }],
        ['Dragon Fruit Cultured Milk Smoothie', { ...smoothie, ...dragonFruit, ...culturedMilk }],
        ['Ube Boba Smoothie', { ...smoothie, ...ube, ...boba }],
        ['Fresh Taro Milkshake', { ...smoothie, 'Taro Puree': 0.07, ...iceCream }],
        ['Avocado Smoothie', { ...smoothie, 'Avocado Puree': 0.08 }],
        ['Chocolate Smoothie', { ...smoothie, ...cocoa }],
        ['Red Bean Smoothie', { ...smoothie, ...redBean }],
        ['Purple Sweet Potato Smoothie', { ...smoothie, 'Purple Sweet Potato Puree': 0.07 }],
        ['Strawberry Chocolate Smoothie', { ...smoothie, ...strawberry, ...cocoa }],
        ['Chocolate Cookie Slush', { ...smoothie, ...cookie }],
        ['Chocolate Cookie Pearl Slush', { ...smoothie, ...cookie, ...boba }],
        ['Thai Tea Pearl Slush', { ...smoothie, 'Thai Tea Mix': 0.02, ...boba }],
        ['Taro Pudding Slush', { ...smoothie, ...taro, ...pudding }],
        ['Peach Lychee Jelly Slush', { ...fruitSlush, ...peach, ...lycheeJelly }],
        ['Mango Ice Cream Slush', { ...fruitSlush, ...mango, ...iceCream }],
        ['Coffee Ice Cream Slush', { ...smoothie, ...coffee, ...iceCream }],
        ['Toasted Coconut Milk Tea Slush', { ...smoothie, 'Black Tea': 0.10, 'Toasted Coconut': 0.02 }]
    ]],
    [specialty, 'Layered drinks, tea with house foams and combinations with toppings included.', 7.50, [
        ['Brown Sugar Cocoa Boba Milk', { ...freshMilk, ...cocoa, ...brownSugar, ...boba }],
        ['Brown Sugar Cookie Boba Milk', { ...freshMilk, ...cookie, ...brownSugar, ...boba }],
        ['Brown Sugar Red Bean Boba Milk', { ...freshMilk, ...redBean, ...brownSugar, ...boba }],
        ['Brown Sugar Grass Jelly Boba Milk', { ...freshMilk, ...grassJelly, ...brownSugar, ...boba }],
        ['Strawberry Matcha Cream Latte', { ...freshMilk, ...strawberry, ...matcha, ...milkFoam }],
        ['Peach Matcha Cream Latte', { ...freshMilk, ...peach, ...matcha, ...milkFoam }],
        ['Mango Matcha Cream Latte', { ...freshMilk, ...mango, ...matcha, ...milkFoam }],
        ['Mango Matcha Smoothie', { ...smoothie, ...mango, ...matcha }],
        ['Strawberry Shortcake Smoothie', { ...smoothie, ...strawberry, ...puffCream, 'Shortcake Crumbs': 0.03 }],
        ['Brown Sugar Creme Brulee Milk Tea', { ...milkTea, ...brownSugar, ...custardFoam }, 7.95],
        ['Strawberry Creme Brulee Latte', { ...freshMilk, ...strawberry, ...custardFoam }, 7.95],
        ['Black Milk Tea with Two Pearls', { ...milkTea, ...boba, ...crystalBoba }],
        ['Earl Grey Milk Tea with Boba, Jelly and Pudding', { ...earlGreyMilkTea, ...boba, ...grassJelly, ...pudding }, 7.95],
        ['Coffee Milk Tea with Pearls and Jellies', { ...milkTea, ...coffee, ...boba, ...pudding, ...lycheeJelly }, 7.95],
        ['Fresh Milk with Pearls, Pudding and Grass Jelly', { ...freshMilk, ...boba, ...pudding, ...grassJelly }],
        ['Jasmine Tea with Salted Cheese Foam', { ...green, ...cheeseFoam }, 6.75],
        ['Black Tea with Salted Cheese Foam', { ...black, ...cheeseFoam }, 6.75],
        ['Roasted Tea with Salted Cheese Foam', { 'Roasted Black Tea': 0.30, ...cheeseFoam }, 6.75],
        ['Oolong Tea with Salted Cheese Foam', { ...oolong, ...cheeseFoam }, 6.75],
        ['Wintermelon Tea with Salted Cheese Foam', { Water: 0.30, ...wintermelon, ...cheeseFoam }],
        ['Mango Green Tea with Salted Cheese Foam', { ...green, ...mango, ...cheeseFoam }],
        ['Coffee with Salted Cheese Foam', { ...coffee, Water: 0.20, ...cheeseFoam }],
        ['Cocoa Milk with Salted Cheese Foam', { ...freshMilk, ...cocoa, ...cheeseFoam }],
        ['Matcha Latte with Salted Cheese Foam', { ...freshMilk, ...matcha, ...cheeseFoam }],
        ['Black Milk Tea with Salted Cheese Foam', { ...milkTea, ...cheeseFoam }],
        ['Black Tea with Milk Foam', { ...black, ...milkFoam }, 6.75],
        ['Jasmine Tea with Milk Foam', { ...green, ...milkFoam }, 6.75],
        ['Oolong Tea with Milk Foam', { ...oolong, ...milkFoam }, 6.75],
        ['Earl Grey Tea with Milk Foam', { ...earlGrey, ...milkFoam }, 6.75],
        ['Wintermelon Tea with Milk Foam', { Water: 0.30, ...wintermelon, ...milkFoam }, 6.75],
        ['Black Tea with Strawberry Milk Foam', { ...black, ...strawberry, ...milkFoam }],
        ['Jasmine Tea with Strawberry Milk Foam', { ...green, ...strawberry, ...milkFoam }],
        ['Chocolate Cookie Milk Tea with Tiramisu Foam', { ...milkTea, ...cookie, 'Tiramisu Cheese Foam': 0.05 }, 7.95],
        ['Matcha Latte with Tiramisu Foam', { ...freshMilk, ...matcha, 'Tiramisu Cheese Foam': 0.05 }, 7.95],
        ['Chocolate Cookie Puff Cream Milk Tea', { ...milkTea, ...cookie, ...puffCream }],
        ['Boba Milk Tea with Puff Cream', { ...milkTea, ...boba, ...puffCream }],
        ['Ube Milk Tea with Taro Puff Cream and Boba', { ...milkTea, ...ube, 'Taro Puff Cream': 0.05, ...boba }, 7.95],
        ['Ube Milk Tea with Taro Balls', { ...milkTea, ...ube, 'Taro Balls': 0.05 }, 7.95],
        ['Strawberry Ice Cream and Lychee Jelly Slush', { ...fruitSlush, ...strawberry, ...iceCream, ...lycheeJelly }, 7.95],
        ['Strawberry Black Tea and Milk Foam Smoothie', { ...smoothie, ...strawberry, 'Black Tea': 0.10, ...milkFoam }],
        ['Strawberry Jasmine Tea and Milk Foam Smoothie', { ...smoothie, ...strawberry, 'Jasmine Green Tea': 0.10, ...milkFoam }],
        ['Salted Caramel Thai Tea Slush', { ...smoothie, 'Thai Tea Mix': 0.02, 'Salted Caramel Syrup': 0.04 }],
        ['Chili Mango Peach Slush', { ...fruitSlush, ...mango, ...peach, ...strawberry, 'Chili Lime Seasoning': 0.01 }],
        ['Chili Lime Mango Slush', { ...fruitSlush, ...mango, 'Lime Juice': 0.02, 'Chili Lime Seasoning': 0.01 }],
        ['Chocolate Cookie Cream Smoothie', { ...smoothie, ...cookie, ...puffCream }],
        ['Taro Cookie Cream Smoothie', { ...smoothie, ...taro, ...cookie, ...puffCream }],
        ['Matcha Cookie Cream Smoothie', { ...smoothie, ...matcha, ...cookie, ...puffCream }],
        ['Thai Tea Cookie Cream Smoothie', { ...smoothie, 'Thai Tea Mix': 0.02, ...cookie, ...puffCream }],
        ['Berry Lychee Juice with Popping Boba', { 'Mixed Berry Juice': 0.22, ...lychee, 'Popping Boba': 0.05 }],
        ['Passion Fruit Green Tea with Pearls and Lychee Jelly', { ...green, ...passionFruit, ...boba, ...lycheeJelly }],
        ['Passion Fruit Green Tea with Pearls and Coconut Jelly', { ...green, ...passionFruit, ...boba, 'Coconut Jelly': 0.04 }],
        ['Peach Black Tea with Honey Jelly', { ...black, ...peach, 'Honey Jelly': 0.04 }],
        ['Peach Jasmine Tea with Honey Jelly', { ...green, ...peach, 'Honey Jelly': 0.04 }],
        ['Peach Oolong Tea with Honey Jelly', { ...oolong, ...peach, 'Honey Jelly': 0.04 }],
        ['Kumquat Lemon Tea with Lychee Jelly', { ...green, ...lemon, 'Kumquat Syrup': 0.04, ...lycheeJelly }],
        ['Mango Green Tea with Popping Boba', { ...green, ...mango, 'Popping Boba': 0.05 }],
        ['Lemon Aiyu Refresher with Crystal Boba', { ...lemonade, ...aiyuJelly, ...crystalBoba }],
        ['Lemon Wintermelon Drink with Basil Seeds', { ...lemon, ...wintermelon, 'Basil Seeds': 0.02, Water: 0.26 }],
        ['Dragon Fruit Lychee Juice with Salted Cheese Foam', { ...dragonFruit, ...lychee, ...cheeseFoam, Water: 0.20 }, 7.95],
        ['Mango Juice with Salted Cheese Foam', { 'Mango Puree': 0.15, ...cheeseFoam, Water: 0.12 }],
        ['Chocolate Cookie Taro Matcha Slush', { ...smoothie, ...taro, ...matcha, ...cookie, ...milkFoam }, 7.95, true],
        ['Chocolate Cookie Taro Slush', { ...smoothie, ...taro, ...cookie }, 7.50, true],
        ['Pineapple Honey Crystal Boba Lemonade', { ...lemon, ...honey, Water: 0.23, ...pineapple, ...crystalBoba }, 7.25, true],
        ['Grapefruit Honey Crystal Boba Lemonade', { ...lemon, ...honey, Water: 0.23, ...grapefruit, ...crystalBoba }, 7.25, true],
        ['Orange Honey Crystal Boba Lemonade', { ...lemon, ...honey, Water: 0.23, ...orange, ...crystalBoba }, 7.25, true],
        ['Raspberry Crystal Boba Lemonade', { ...lemonade, 'Raspberry Puree': 0.05, ...crystalBoba }, 7.25, true],
        ['Raspberry Pineapple Green Tea with Aiyu', { ...green, 'Raspberry Puree': 0.04, ...pineapple, ...aiyuJelly }, 7.25, true],
        ['Strawberry Milk with Sakura Pearls', { ...freshMilk, ...strawberry, 'Sakura Crystal Boba': 0.05 }, 7.25, true],
        ['Strawberry Matcha Latte with Sakura Pearls', { ...freshMilk, ...strawberry, ...matcha, 'Sakura Crystal Boba': 0.05 }, 7.75, true],
        ['House Brown Sugar Matcha Boba Latte', { ...freshMilk, ...matcha, ...brownSugar, ...boba }],
        ['House Strawberry Mango Jasmine Tea with Popping Boba', { ...green, ...strawberry, ...mango, 'Popping Boba': 0.05 }],
        ['House Wintermelon Oolong with Honey and Grass Jelly', { ...oolong, ...wintermelon, ...honey, ...grassJelly }]
    ]],
    [seasonalSection, 'Seasonal drinks and treats.', 7.50, [
        ['Taro Cherry Boba Milk Tea', { ...milkTea, ...taro, 'Cherry Puree': 0.04, ...boba }, 7.50, true],
        ['Taro Thai Milk Tea', { ...thaiMilkTea, ...taro }, 6.95, true],
        ['Autumn Pumpkin Soup', { 'Pumpkin Puree': 0.20, 'Vegetable Stock': 0.25 }, 6.50, true],
        ['Pumpkin Pie', { 'Pumpkin Puree': 0.12, 'Pie Crust': 1 }, 5.50, true]
    ]],
    [coffeeSection, 'Espresso, milk coffee and tea-coffee blends.', 5.95, [
        ['Sweet Milk Coffee', { ...coffee, ...milk, 'Cane Syrup': 0.025 }],
        ['Espresso Latte', { ...coffee, ...freshMilk }],
        ['Coffee Milk Tea', { ...milkTea, ...coffee }],
        ['Coffee Jelly Milk Tea', { ...milkTea, ...coffee, 'Coffee Jelly': 0.04 }, 6.75],
        ['Vietnamese Coffee', { ...coffee, 'Condensed Milk': 0.04, Water: 0.10 }],
        ['Coconut Coffee', { ...coffee, ...coconut, ...milk }],
        ['Black Coffee with Milk Foam', { ...coffee, ...milkFoam, Water: 0.20 }, 6.50]
    ]],
    [snacks, 'Food and small bites.', 6.00, [
        ['Bubble Waffle', waffle],
        ['Matcha Bubble Waffle', { ...waffle, ...matcha }, 6.50],
        ['Chocolate Bubble Waffle', { ...waffle, ...cocoa }, 6.50],
        ['Chocolate Cookie Bubble Waffle', { ...waffle, ...cookie }, 6.75],
        ['Boba Bubble Waffle', { ...waffle, ...boba }, 6.75]
    ]]
];

const destinationForSpecialty = name => {
    if (/slush|smoothie/i.test(name)) return blended;
    if (/coffee/i.test(name)) return coffeeSection;
    if (/latte|matcha/i.test(name) && !/milk tea/i.test(name)) return lattes;
    if (/tea|milk/i.test(name)) return milkTeas;
    return fruitTeas;
};

const items = sections.flatMap(([section, , defaultPrice, entries]) =>
    entries.map(([name, ingredients, price = defaultPrice, seasonal = false]) => {
        const targetSection = section === specialty ? destinationForSpecialty(name) : section;
        const food = targetSection === snacks || ['Autumn Pumpkin Soup', 'Pumpkin Pie'].includes(name);
        return { name, section: targetSection, price, seasonal, recipe: food ? ingredients : { ...drinkSupplies, ...ingredients } };
    }));

// Only ingredients that may need a new inventory record are listed here.
const newIngredients = {
    L: [
        'Water', 'Sparkling Water', 'Earl Grey Tea', 'Roasted Black Tea', 'Espresso', 'Longan Honey',
        'Grapefruit Juice', 'Orange Juice', 'Pineapple Juice', 'Pennywort Juice', 'Sugarcane Juice',
        'Coconut Water', 'Mixed Berry Juice', 'Lime Juice', 'Hibiscus Concentrate',
        'Cultured Milk Drink', 'Cane Syrup', 'Kumquat Syrup', 'Caramel Syrup', 'Salted Caramel Syrup',
        'Toffee Syrup', 'Rosehip Syrup', 'Coconut Cream', 'Condensed Milk', 'Ube Puree',
        'Taro Puree', 'Purple Sweet Potato Puree', 'Dragon Fruit Puree', 'Kiwi Puree', 'Honeydew Puree', 'Avocado Puree',
        'Cherry Puree', 'Raspberry Puree', 'Pumpkin Puree', 'Vegetable Stock'
    ],
    kg: ['Ice', 'Cocoa Powder', 'Chocolate Cookie Crumbs', 'Shortcake Crumbs', 'Bubble Waffle Batter', 'Mint', 'Toasted Coconut', 'Chili Lime Seasoning', 'Pie Crust'],
    toppings: [
        'Crystal Boba', 'Lychee Jelly', 'Aiyu Jelly', 'Coconut Jelly', 'Honey Jelly', 'Coffee Jelly',
        'Egg Pudding', 'Custard Foam', 'Milk Foam', 'Salted Cheese Foam', 'Tiramisu Cheese Foam',
        'Puff Cream', 'Taro Puff Cream', 'Sweet Red Beans', 'Taro Balls', 'Basil Seeds', 'Vanilla Ice Cream', 'Sakura Crystal Boba'
    ]
};

module.exports = {
    items,
    sections: sections.filter(([name]) => name !== specialty).map(([name, description]) => ({ name, description })),
    classicSection: classics,
    specialtySection: specialty,
    classicMoves: ['Classic Black Tea', 'Jasmine Green Tea', 'Wintermelon Tea'],
    newIngredients: [
        ...newIngredients.L.map(name => ({ name, unit: 'L', type: 'ingredient' })),
        ...newIngredients.kg.map(name => ({ name, unit: 'kg', type: 'ingredient' })),
        ...newIngredients.toppings.map(name => ({ name, unit: 'kg', type: 'topping' }))
    ]
};
