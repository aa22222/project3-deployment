const express = require('express');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv').config();
const { createRewards } = require('./lib/rewards');
const { registerXReport } = require('./lib/x-report');
const { createTranslationRouter } = require('./lib/translation');
const { createWeatherRouter } = require('./lib/weather');
const { createAssistantRouter } = require('./lib/assistant');
const { registerStaffAuth } = require('./lib/staff-auth');
const { standardToppings, toppingPrices } = require('./lib/menu-toppings');
const { drinkSizes } = require('./lib/drink-sizes');
const { stockPlan, stockAvailability } = require('./lib/inventory');

// Create express app
const app = express();
const port = Number(process.env.PORT) || 3000;
const menuImageAliases = {
    'taro-ice-blended-slush': 'taro-smoothie',
    'taro-milk-drink': 'taro-milk',
    'passion-fruit-black-tea': 'passion-fruit-tea',
    'grapefruit-black-tea': 'grapefruit-tea',
    'lemon-jasmine-tea': 'lemon-green-tea',
    'mango-passion-fruit-tea': 'mango-passion-fruit-green-tea'
};
function getMenuImage(itemName) {
    const name = String(itemName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const imageName = menuImageAliases[name] || name;
    const filename = ['png', 'jpg', 'webp'].map(extension => `${imageName}.${extension}`)
        .find(file => fs.existsSync(path.join(__dirname, 'public', 'images', 'menu', file)));
    return filename ? `/images/menu/${filename}` : null;
}
const drinkLevels = Object.fromEntries(['ice', 'sweetness'].map(name => [
    name, (name === 'sweetness' ? [125, 100, 50, 25, 0] : [100, 50, 25, 0])
        .map(percent => `${percent}% ${name}`)
]));
drinkLevels.ice.push('Hot');
const levelOptions = Object.values(drinkLevels);
const drinkLevelsFlat = levelOptions.flat();
const drinkSizeValues = drinkSizes.map(size => size.value);
function isCustomizableDrink(itemName) {
    const name = String(itemName).toLowerCase();
    if (/\bwaffles?\b/.test(name)) return false;
    const isFood = /\b(mochi|soup|pastry|sandwich|salad|snack|waffle)\b|\b(pie|cake|cookie)(?:$| with )/.test(name);
    const isDrink = /\b(tea|smoothie|slush|coffee|latte|espresso|juice|lemonade|soda|boba|frappe|milk|milkshake|drink|punch|refresher|oolong)\b/.test(name);
    return isDrink && !isFood;
}
function getAvailableCustomizations(itemName, extraToppings = []) {
    const name = String(itemName).toLowerCase();
    if (/\bwaffles?\b/.test(name)) return [];
    const customizableDrink = isCustomizableDrink(itemName);
    const toppings = new Set([...(customizableDrink ? standardToppings : []), ...extraToppings]);
    const availableToppings = [...toppingPrices.keys()].filter(topping => toppings.has(topping));
    const levels = /\b(smoothie|slush)\b/.test(name)
        ? drinkLevelsFlat.filter(level => !drinkLevels.ice.includes(level))
        : drinkLevelsFlat;
    return customizableDrink ? [...availableToppings, ...levels, ...drinkSizeValues] : availableToppings;
}
const kitchenOrderStatuses = new Set(['New', 'Preparing', 'Ready', 'Cancelled', 'Done']);

// Create pool
const pool = new Pool({
    user: process.env.PSQL_USER,
    host: process.env.PSQL_HOST,
    database: process.env.PSQL_DATABASE,
    password: process.env.PSQL_PASSWORD,
    port: process.env.PSQL_PORT,
    ssl: {rejectUnauthorized: false}
});

// Add process hook to shutdown pool
process.on('SIGINT', function() {
    if (pool) pool.end();
    console.log('Application successfully shutdown');
    process.exit(0);
});

app.set("view engine", "ejs");
app.use(express.static('public'));
app.use(express.json());
app.use('/api/translate', createTranslationRouter());
app.use('/api/weather', createWeatherRouter());
app.use('/api/assistant', createAssistantRouter(pool, getAvailableCustomizations));
const rewards = createRewards({ pool });
app.use('/api/rewards', rewards.router);
registerStaffAuth(app);
registerXReport(app, pool);

async function loadMenu() {
    const { rows } = await pool.query(
        'SELECT s.section_id, s.name AS section_name, s.description AS section_description, s.display_order, ' +
        'i.menu_item_id, i.item_name, i.current_price, i.is_seasonal, i.extra_toppings, recipe.ingredients, recipe.available, recipe.stock_recipe, ' +
        '(SELECT json_agg(inv) FROM inventory_item inv) AS stock_inventory ' +
        'FROM menu_section s LEFT JOIN menu_item i ON i.section_id = s.section_id AND i.deleted_at IS NULL ' +
        'LEFT JOIN LATERAL (SELECT array_agg(inv.item_name ORDER BY inv.item_name) FILTER (WHERE inv.item_type <> \'supply\') AS ingredients, ' +
        'COALESCE(bool_and(inv.quantity_in_stock >= r.quantity_required), false) AS available, ' +
        "json_agg(json_build_object('inventory_item_id', inv.inventory_item_id, 'item_name', inv.item_name, 'item_type', inv.item_type, 'quantity_required', r.quantity_required)) AS stock_recipe " +
        'FROM menu_item_ingredient r JOIN inventory_item inv USING (inventory_item_id) WHERE r.menu_item_id = i.menu_item_id) recipe ON true ' +
        'ORDER BY i.item_name, s.section_id'
    );
    const inventory = new Map((rows[0]?.stock_inventory || []).map(item => [item.item_name, item]));
    const sections = new Map();
    const menuItems = [];
    for (const row of rows) {
        const { section_id, section_name, section_description, display_order, menu_item_id, item_name, current_price, is_seasonal, available, extra_toppings } = row;
        sections.set(section_id, { section_id, name: section_name, description: section_description, display_order });
        if (menu_item_id != null) menuItems.push({
            menu_item_id,
            item_name,
            current_price,
            is_seasonal,
            extra_toppings,
            available,
            ...(row.stock_inventory ? stockAvailability(row.stock_recipe || [], inventory, getAvailableCustomizations(item_name, extra_toppings)) : {}),
            ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
            section_id
        });
    }
    const menuSections = [...sections.values()].sort((a, b) => a.display_order - b.display_order || a.section_id - b.section_id);
    return { menuItems, menuSections };
}

async function renderOrderPage(req, res, view, pageTitle) {
    try {
        const menu = await loadMenu();
        const menuItems = menu.menuItems.map(item => ({
            ...item,
            imageUrl: getMenuImage(item.item_name),
            customizations: getAvailableCustomizations(item.item_name, item.extra_toppings)
        }));
        const categories = new Map(menu.menuSections.map(section => [section.section_id, { ...section, items: [] }]));
        for (const item of menuItems) categories.get(item.section_id).items.push(item);
        for (const category of categories.values()) {
            if (pageTitle === 'Customer Kiosk' && category.name === 'Seasonal') {
                const seasonalCardOrder = new Map([
                    'Taro Cherry Boba Milk Tea',
                    'Taro Thai Milk Tea',
                    'Autumn Pumpkin Soup',
                    'Pumpkin Pie'
                ].map((name, index) => [name, index]));
                category.items.sort((a, b) => seasonalCardOrder.get(a.item_name) - seasonalCardOrder.get(b.item_name));
            } else {
                category.items.sort((a, b) => Number(a.available === false) - Number(b.available === false));
            }
        }
        res.render(view, {
            menuItems,
            pageTitle,
            toppingPrices,
            drinkLevels,
            drinkSizes,
            orderBootstrap: JSON.stringify({
                mode: pageTitle === 'Cashier' ? 'cashier' : pageTitle === 'Customer Kiosk' ? 'kiosk' : 'mobile',
                toppingPrices: [...toppingPrices],
                drinkLevels,
                drinkSizes: drinkSizes.map(({ value, priceCents }) => [value, priceCents]),
                menuItems: menuItems.map(item => ({
                    menuItemId: Number(item.menu_item_id),
                    name: item.item_name,
                    basePrice: String(item.current_price),
                    availableSizes: item.availableSizes,
                    unavailableToppings: item.unavailableToppings,
                    customizationOptions: item.customizations
                }))
            }).replace(/</g, '\\u003c'),
            kioskMenuCategories: [...categories.values()].filter(category => category.items.length > 0)
        });
    } catch (error) {
        console.error(`Could not load ${pageTitle.toLowerCase()} menu:`, error);
        res.status(500).send('Could not load the menu. Check the database connection.');
    }
}

app.get('/', (req, res) => res.render('portal'));
app.get('/manager', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const inventory = (await pool.query(
            'SELECT inventory_item_id, item_name, item_type, quantity_in_stock, stock_version, unit, reorder_level FROM inventory_item ORDER BY item_name'
        )).rows;
        res.render('manager', { inventory, error: '' });
    } catch (error) {
        console.error('Could not load inventory:', error);
        res.status(500).render('manager', { inventory: [], error: 'Could not load inventory. Please refresh to try again.' });
    }
});
app.get('/api/inventory', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.json((await pool.query('SELECT inventory_item_id, quantity_in_stock, stock_version, reorder_level FROM inventory_item ORDER BY inventory_item_id')).rows); }
    catch { res.status(500).json({ error: 'Could not refresh inventory.' }); }
});
app.get('/api/stock', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { menuItems } = await loadMenu();
        res.json(menuItems.map(item => ({ menuItemId: Number(item.menu_item_id), available: item.available, availableSizes: item.availableSizes, unavailableToppings: item.unavailableToppings })));
    } catch { res.status(500).json({ error: 'Could not refresh menu availability.' }); }
});
app.get('/manager/combinations', async (req, res) => {
    try {
        const combinations = (await pool.query(
            'SELECT mi.item_name AS drink_name, COALESCE(topping.item_name, initcap(trim(c.customization))) AS topping_name, ' +
            'SUM(oi.quantity)::int AS drinks_sold, COUNT(DISTINCT oi.order_id)::int AS order_count ' +
            'FROM order_item oi JOIN menu_item mi ON mi.menu_item_id = oi.menu_item_id ' +
            "CROSS JOIN LATERAL regexp_split_to_table(oi.customizations, ',\\s*') AS c(customization) " +
            "LEFT JOIN inventory_item topping ON topping.item_type = 'topping' " +
            'AND lower(topping.item_name) = lower(trim(c.customization)) ' +
            'WHERE mi.deleted_at IS NULL AND (lower(trim(c.customization)) = ANY($1::text[]) OR topping.inventory_item_id IS NOT NULL) ' +
            'GROUP BY mi.menu_item_id, mi.item_name, topping.inventory_item_id, topping.item_name, c.customization ' +
            'ORDER BY drinks_sold DESC, order_count DESC, drink_name, topping_name LIMIT 20',
            [[...toppingPrices.keys()].map(name => name.toLowerCase())]
        )).rows;
        res.render('manager-combinations', { combinations, error: '' });
    } catch (error) {
        console.error('Could not load popular combinations:', error);
        res.status(500).render('manager-combinations', {
            combinations: [], error: 'Could not load popular combinations. Please refresh to try again.'
        });
    }
});
app.get('/manager/menu', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const [menu, inventory] = await Promise.all([
            loadMenu(),
            pool.query('SELECT inventory_item_id, item_name, unit FROM inventory_item ORDER BY item_name')
        ]);
        res.render('manager-menu', { ...menu, inventoryItems: inventory.rows, error: '' });
    } catch (error) {
        console.error('Could not load manager menu:', error);
        res.status(500).render('manager-menu', { menuItems: [], menuSections: [], inventoryItems: [], error: 'Could not load the menu. Please refresh to try again.' });
    }
});

const isPositiveSqlInteger = value => Number.isInteger(value) && value > 0 && value <= 2147483647;
const menuItemFields = 'menu_item_id, item_name, current_price, is_seasonal, section_id';
const validMenuItemDetails = (name, price, isSeasonal) =>
    name.length > 0 && name.length <= 200 && typeof price === 'number' && price >= 0 &&
    price <= 999999.99 && /^\d+(\.\d{1,2})?$/.test(String(price)) && typeof isSeasonal === 'boolean';
const menuItemDetailsError = 'Enter a name of 1–200 characters, a valid price, and whether the item is seasonal.';

function recipeError(ingredients) {
    if (!Array.isArray(ingredients) || !ingredients.length || ingredients.some(ingredient =>
        !isPositiveSqlInteger(ingredient?.inventoryItemId) || typeof ingredient.quantity !== 'number' ||
        ingredient.quantity <= 0 || ingredient.quantity > 99999999.9999 ||
        !/^\d+(\.\d{1,4})?$/.test(String(ingredient.quantity)))) {
        return 'Choose at least one inventory ingredient and enter a positive quantity with up to four decimal places for each.';
    }
    if (new Set(ingredients.map(ingredient => ingredient.inventoryItemId)).size !== ingredients.length) return 'Choose each inventory ingredient only once.';
}
async function insertRecipe(client, id, ingredients) {
    await client.query(
        'INSERT INTO menu_item_ingredient (menu_item_id, inventory_item_id, quantity_required) ' +
        'SELECT $1, inventory_item_id, quantity FROM unnest($2::integer[], $3::numeric[]) AS recipe(inventory_item_id, quantity)',
        [id, ingredients.map(ingredient => ingredient.inventoryItemId), ingredients.map(ingredient => ingredient.quantity)]
    );
}

app.get('/api/menu/:id/recipe', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = Number(req.params.id);
    if (!isPositiveSqlInteger(id)) return res.status(400).json({ error: 'Choose a valid menu item.' });
    try {
        const { rows } = await pool.query(
            'SELECT m.item_name, r.inventory_item_id, r.quantity_required FROM menu_item m ' +
            'LEFT JOIN menu_item_ingredient r USING (menu_item_id) ' +
            'WHERE m.menu_item_id = $1 AND m.deleted_at IS NULL ORDER BY r.inventory_item_id', [id]
        );
        if (!rows.length) return res.status(404).json({ error: 'Menu item no longer available. Refresh the menu.' });
        res.json({ menuItemId: id, name: rows[0].item_name, ingredients: rows.filter(row => row.inventory_item_id != null).map(row => ({ inventoryItemId: Number(row.inventory_item_id), quantity: Number(row.quantity_required) })) });
    } catch {
        res.status(500).json({ error: 'Could not load the recipe. Close and reopen to try again.' });
    }
});
app.patch('/api/menu/:id/recipe', async (req, res) => {
    const id = Number(req.params.id), ingredients = req.body?.ingredients;
    if (!isPositiveSqlInteger(id)) return res.status(400).json({ error: 'Choose a valid menu item.' });
    const invalid = recipeError(ingredients);
    if (invalid) return res.status(400).json({ error: invalid });
    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        const { rows } = await client.query('SELECT menu_item_id FROM menu_item WHERE menu_item_id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
        if (!rows.length) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Menu item no longer available. Refresh the menu.' });
        }
        await client.query('DELETE FROM menu_item_ingredient WHERE menu_item_id = $1', [id]);
        await insertRecipe(client, id, ingredients);
        await client.query('COMMIT');
        res.json({ menuItemId: id, ingredients });
    } catch (error) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        res.status(error.code === '23503' ? 400 : 500).json({ error: error.code === '23503'
            ? 'An inventory ingredient is no longer available. Refresh the menu and choose again.'
            : 'Could not confirm the recipe save. Close and reopen to check before retrying.' });
    } finally { if (client) client.release(); }
});

app.post('/api/menu', async (req, res) => {
    const { name, price, isSeasonal, sectionId, ingredients } = req.body || {};
    const itemName = typeof name === 'string' ? name.trim() : '';
    if (!validMenuItemDetails(itemName, price, isSeasonal)) {
        return res.status(400).json({ error: menuItemDetailsError });
    }
    if (!isPositiveSqlInteger(sectionId)) return res.status(400).json({ error: 'Choose a valid section.' });
    const invalidRecipe = recipeError(ingredients);
    if (invalidRecipe) return res.status(400).json({ error: invalidRecipe });

    let client;
    let savingRecipe = false;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        // Serialize writers while allocating an ID for the existing integer primary key.
        await client.query('LOCK TABLE menu_item IN SHARE ROW EXCLUSIVE MODE');
        const { rows: [item] } = await client.query(
            'INSERT INTO menu_item (menu_item_id, item_name, current_price, is_seasonal, section_id) ' +
            'SELECT GREATEST(COALESCE(MAX(menu_item_id), 0), 0) + 1, $1, $2, $3, $4 FROM menu_item ' +
            `RETURNING ${menuItemFields}`,
            [itemName, price, isSeasonal, sectionId]
        );
        savingRecipe = true;
        await insertRecipe(client, item.menu_item_id, ingredients);
        await client.query('COMMIT');
        return res.status(201).json(item);
    } catch (error) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        if (error.code === '23505' && error.constraint !== 'menu_item_pkey' && !savingRecipe) {
            return res.status(409).json({ error: 'A menu item with that name already exists. Choose another name.' });
        }
        if (error.code === '23503') {
            return res.status(400).json({ error: savingRecipe
                ? 'An inventory ingredient is no longer available. Refresh the menu and choose again.'
                : 'That section is no longer available. Refresh the menu and choose another section.' });
        }
        console.error('Could not add menu item:', error);
        return res.status(500).json({ error: 'Could not add the menu item. Please try again.' });
    } finally {
        if (client) client.release();
    }
});

async function saveMenuSection(req, res) {
    const id = req.params.id === undefined ? null : Number(req.params.id);
    const { name, description, displayOrder } = req.body || {};
    const sectionName = typeof name === 'string' ? name.trim() : '';
    if ((id !== null && !isPositiveSqlInteger(id)) || !sectionName || sectionName.length > 200 ||
        typeof description !== 'string' || description.length > 500 || !isPositiveSqlInteger(displayOrder)) {
        return res.status(400).json({ error: 'Enter a section name of 1–200 characters, a description of up to 500 characters, and a positive whole number for display order.' });
    }
    try {
        const fields = 'section_id, name, description, display_order';
        const values = [sectionName, description.trim(), displayOrder];
        const { rows: [section] } = id === null
            ? await pool.query(`INSERT INTO menu_section (name, description, display_order) VALUES ($1, $2, $3) RETURNING ${fields}`, values)
            : await pool.query(`UPDATE menu_section SET name = $1, description = $2, display_order = $3 WHERE section_id = $4 RETURNING ${fields}`, [...values, id]);
        if (!section) return res.status(404).json({ error: 'Section not found. Refresh the page.' });
        return res.status(id === null ? 201 : 200).json(section);
    } catch (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'A section with that name already exists.' });
        console.error('Could not save menu section:', error);
        return res.status(500).json({ error: 'Could not save the section. Please try again.' });
    }
}

app.post('/api/menu/sections', saveMenuSection);
app.patch('/api/menu/sections/:id', saveMenuSection);
app.delete('/api/menu/sections/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!isPositiveSqlInteger(id)) return res.status(400).json({ error: 'Choose a valid section.' });
    try {
        const { rowCount } = await pool.query('DELETE FROM menu_section WHERE section_id = $1', [id]);
        if (!rowCount) return res.status(404).json({ error: 'Section not found. Refresh the page.' });
        return res.status(204).end();
    } catch (error) {
        if (error.code === '23503') return res.status(409).json({ error: 'Move the items in this section before deleting it.' });
        console.error('Could not delete menu section:', error);
        return res.status(500).json({ error: 'Could not delete the section. Please try again.' });
    }
});

app.patch('/api/menu/:id', async (req, res) => {
    const id = Number(req.params.id);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const price = req.body?.price;
    const isSeasonal = req.body?.isSeasonal;
    const sectionId = req.body?.sectionId;
    if (!isPositiveSqlInteger(id) || !validMenuItemDetails(name, price, isSeasonal)) {
        return res.status(400).json({ error: menuItemDetailsError });
    }
    if (sectionId !== undefined && !isPositiveSqlInteger(sectionId)) {
        return res.status(400).json({ error: 'Choose a valid section.' });
    }
    try {
        const item = (await pool.query(
            'UPDATE menu_item SET item_name = $1, current_price = $2, is_seasonal = $3, section_id = COALESCE($5, section_id) ' +
            `WHERE menu_item_id = $4 AND deleted_at IS NULL RETURNING ${menuItemFields}`,
            [name, price, isSeasonal, id, sectionId ?? null]
        )).rows[0];
        if (!item) return res.status(404).json({ error: 'Menu item not found. Refresh the page.' });
        res.json(item);
    } catch (error) {
        if (error.code === '23505') return res.status(409).json({ error: 'A menu item with that name already exists. Choose another name.' });
        if (error.code === '23503' && error.constraint === 'menu_item_section_fk') {
            return res.status(400).json({ error: 'That section is no longer available. Refresh the menu and choose another section.' });
        }
        console.error('Could not update menu item:', error);
        res.status(500).json({ error: 'Could not save the menu item. Please try again.' });
    }
});
app.delete('/api/menu/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!isPositiveSqlInteger(id)) return res.status(400).json({ error: 'Choose a valid menu item.' });
    try {
        const { rowCount } = await pool.query(
            'UPDATE menu_item SET deleted_at = CURRENT_TIMESTAMP, section_id = NULL WHERE menu_item_id = $1 AND deleted_at IS NULL',
            [id]
        );
        if (!rowCount) return res.status(404).json({ error: 'Menu item no longer available. Refresh the menu.' });
        return res.status(204).end();
    } catch (error) {
        console.error('Could not delete menu item:', error);
        return res.status(500).json({ error: 'Could not delete the menu item. Please try again.' });
    }
});
app.get('/manager/payroll', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const employees = (await pool.query(
            'SELECT employee_id, first_name, last_name, hourly_wage AS hourly_rate, hours_worked, ' +
            'ROUND(hourly_wage * hours_worked, 2) AS gross_pay ' +
            'FROM employee ORDER BY last_name, first_name, employee_id'
        )).rows;
        const safeColumns = employees.length ? Object.keys(employees[0]).filter(column =>
            /(^id$|employee.*id|first.*name|last.*name|full.*name|employee.*name|position|role|title|salary|wage|pay|hour|rate|commission|bonus)/i.test(column)
        ) : [];
        res.render('payroll', { employees, columns: safeColumns, error: '' });
    } catch (error) {
        console.error('Could not load payroll:', error);
        res.status(500).render('payroll', { employees: [], columns: [], error: 'Could not load payroll information. Please refresh to try again.' });
    }
});
app.patch('/api/inventory/:id', async (req, res) => {
    const id = Number(req.params.id);
    const quantity = req.body?.quantity;
    const version = req.body?.version;
    if (!Number.isSafeInteger(id) || id < 1 || typeof quantity !== 'number' ||
        !Number.isFinite(quantity) || quantity < 0 || quantity > 9999999999.99 || !/^\d+(\.\d{1,6})?$/.test(String(quantity))) {
        return res.status(400).json({ error: 'Enter a valid quantity from 0 to 9999999999.99 with at most six decimal places.' });
    }
    if (!/^[0-9]+$/.test(String(version))) return res.status(409).json({ error: 'Refresh inventory before saving stock.' });
    try {
        const item = (await pool.query(
            'UPDATE inventory_item SET quantity_in_stock = $1, stock_version = stock_version + 1 WHERE inventory_item_id = $2 AND stock_version = $3 RETURNING inventory_item_id, quantity_in_stock, stock_version, reorder_level',
            [quantity, id, version]
        )).rows[0];
        if (!item) return res.status(409).json({ error: 'Stock changed since this page loaded. Refresh inventory before saving.' });
        res.json(item);
    } catch (error) {
        console.error('Could not update inventory:', error);
        res.status(500).json({ error: 'Could not save inventory. Please try again.' });
    }
});
app.get('/cashier', (req, res) => renderOrderPage(req, res, 'cashier', 'Cashier'));
app.get('/mobile', (req, res) => renderOrderPage(req, res, 'cashier', 'Mobile Ordering'));
app.get('/kiosk', (req, res) => renderOrderPage(req, res, 'cashier', 'Customer Kiosk'));
app.get('/kitchen', (req, res) => res.render('kitchen'));
// Coalesce mobile checkout retries, including a response lost after the order saved.
const checkoutRequests = new Map();
app.post('/orders', async (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key) return next();
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(key)) return res.status(400).json({ error: 'Invalid checkout identifier.' });
    const payload = JSON.stringify(req.body);
    const existing = checkoutRequests.get(key);
    if (existing) {
        if (existing.payload !== payload) return res.status(409).json({ error: 'This checkout identifier belongs to a different order.' });
        const result = await existing.result;
        return res.status(result.status).json(result.body);
    }
    // Never evict a saved checkout during this server session: a late retry must stay safe.
    if (checkoutRequests.size >= 10000) return res.status(503).json({ error: 'Mobile checkout is temporarily unavailable. Please order at the counter.' });
    let finish;
    const entry = { payload, result: new Promise(resolve => { finish = resolve; }) };
    checkoutRequests.set(key, entry);
    const sendJson = res.json.bind(res);
    res.json = body => {
        finish({ status: res.statusCode, body });
        if (res.statusCode >= 400) checkoutRequests.delete(key);
        return sendJson(body);
    };
    next();
});
app.post('/orders', async (req, res) => {
    const submittedItems = req.body && req.body.items;
    const paymentMethod = req.body && req.body.paymentMethod;
    const allowedPaymentMethods = new Set(['Cash', 'Card', 'Gift card', 'Mobile pay']);
    if (!allowedPaymentMethods.has(paymentMethod)) {
        return res.status(400).json({ error: 'Choose Cash, Card, Gift card, or Mobile pay.' });
    }
    if (!Array.isArray(submittedItems) || submittedItems.length === 0) {
        return res.status(400).json({ error: 'Add a drink to the order first.' });
    }

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        await client.query('LOCK TABLE customer_order, order_item IN SHARE ROW EXCLUSIVE MODE');
        await client.query('LOCK TABLE inventory_item IN ROW EXCLUSIVE MODE');

        const menuResult = await client.query(
            'SELECT menu_item_id, item_name, current_price, extra_toppings FROM menu_item ' +
            'WHERE menu_item_id = ANY($1::int[]) AND deleted_at IS NULL FOR SHARE',
            [submittedItems.map(item => Number(item.menuItemId))]
        );
        const menuById = new Map(menuResult.rows.map(item => [Number(item.menu_item_id), item]));
        const items = submittedItems.map(item => {
            const menuItemId = Number(item.menuItemId);
            const quantity = Number(item.quantity);
            const customizations = Array.isArray(item.customizations) ? item.customizations : [];
            const menuItem = menuById.get(menuItemId);
            if (!menuItem) {
                throw Object.assign(new Error('An item is no longer available. Remove it from your order and try again.'), { status: 400 });
            }
            const allowedCustomizations = new Set(getAvailableCustomizations(menuItem.item_name, menuItem.extra_toppings));
            const selectedSizes = customizations.filter(value => drinkSizeValues.includes(value));
            const hasDrinkSizes = isCustomizableDrink(menuItem.item_name);
            if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000 ||
                customizations.some(value => !allowedCustomizations.has(value)) ||
                new Set(customizations).size !== customizations.length ||
                levelOptions.some(options => customizations.filter(value => options.includes(value)).length > 1) ||
                (hasDrinkSizes ? selectedSizes.length !== 1 : selectedSizes.length !== 0)) {
                throw new Error('One or more order items are invalid. Refresh the page and try again.');
            }
            const toppingCents = customizations.reduce((sum, name) => sum + (toppingPrices.get(name) ?? 0), 0);
            const sizeCents = drinkSizes.find(size => selectedSizes.includes(size.value))?.priceCents || 0;
            const unitPriceCents = Math.round(Number(menuItem.current_price) * 100) + toppingCents + sizeCents;
            return { menuItemId, quantity, customizations, menuItem, unitPriceCents };
        });

        const subtotalCents = items.reduce((sum, item) => sum + item.unitPriceCents * item.quantity, 0);
        const reward = await rewards.prepareOrder(req.body.rewardsToken, req.body.redeemReward, subtotalCents, client);
        const idResult = await client.query(
            'SELECT (SELECT COALESCE(MAX(order_id), 0) + 1 FROM customer_order) AS order_id, ' +
            '(SELECT COALESCE(MAX(order_item_id), 0) + 1 FROM order_item) AS order_item_id'
        );
        let orderId = Number(idResult.rows[0].order_id);
        let orderItemId = Number(idResult.rows[0].order_item_id);
        await client.query(
            'INSERT INTO customer_order(order_id, order_time, total_price, payment_method) VALUES ($1, CURRENT_TIMESTAMP AT TIME ZONE \'UTC\', $2, $3)',
            [orderId, (reward.totalCents / 100).toFixed(2), paymentMethod]
        );

        const inventory = new Map((await client.query('SELECT inventory_item_id, item_name, item_type, quantity_in_stock FROM inventory_item')).rows.map(row => [row.item_name, row]));
        const usage = new Map();
        for (const item of items) {
            await client.query(
                'INSERT INTO order_item(order_item_id, order_id, menu_item_id, quantity, unit_price, customizations) ' +
                'VALUES ($1, $2, $3, $4, $5, $6)',
                [orderItemId++, orderId, item.menuItemId, item.quantity, (item.unitPriceCents / 100).toFixed(2), item.customizations.join(', ')]
            );

            const recipe = await client.query(
                'SELECT r.inventory_item_id, r.quantity_required, i.item_name, i.item_type FROM menu_item_ingredient r JOIN inventory_item i USING (inventory_item_id) WHERE r.menu_item_id = $1',
                [item.menuItemId]
            );
            if (recipe.rowCount === 0) {
                throw new Error(`${item.menuItem.item_name} has no inventory recipe configured.`);
            }
            for (const ingredient of stockPlan(recipe.rows, inventory, item.customizations, item.quantity)) {
                const previous = usage.get(ingredient.id);
                usage.set(ingredient.id, { ...ingredient, quantity: Number(((previous?.quantity || 0) + ingredient.quantity).toFixed(6)) });
            }
        }
        for (const ingredient of [...usage.values()].sort((a, b) => a.id - b.id)) {
            const stock = await client.query(
                'UPDATE inventory_item SET quantity_in_stock = quantity_in_stock - $1, stock_version = stock_version + 1 ' +
                'WHERE inventory_item_id = $2 AND quantity_in_stock >= $1', [ingredient.quantity, ingredient.id]
            );
            if (stock.rowCount !== 1) throw new Error(`There is not enough inventory for ${ingredient.name}.`);
            await client.query('INSERT INTO order_inventory_usage (order_id, inventory_item_id, quantity) VALUES ($1, $2, $3)', [orderId, ingredient.id, ingredient.quantity]);
        }

        await rewards.completeOrder(reward, orderId, client);
        await client.query('COMMIT');
        client.release();
        client = null;
        return res.json({ orderId, subtotal: (subtotalCents / 100).toFixed(2), discount: (reward.discountCents / 100).toFixed(2), total: (reward.totalCents / 100).toFixed(2), paymentMethod, rewards: await rewards.orderResult(reward, orderId) });
    } catch (error) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        const clientError = /invalid|no inventory recipe|inventory is not configured|not enough inventory/i.test(error.message || '');
        console.error('Could not submit order:', error);
        return res.status(error.status || (clientError ? 400 : 500)).json({
            error: error.status || clientError ? error.message : 'Could not submit the order. Please try again.'
        });
    } finally {
        if (client) client.release();
    }
});

app.get('/api/kitchen/orders', async (req, res) => {
    try {
        const result = await pool.query(
            'WITH kitchen_queue AS ((' +
            'SELECT co.order_id, co.order_time AT TIME ZONE \'UTC\' AS order_time, co.total_price, COALESCE(kos.status, \'New\') AS status, kos.updated_at AS status_updated_at ' +
            'FROM customer_order co ' +
            'LEFT JOIN kitchen_order_status kos ON kos.order_id = co.order_id ' +
            'WHERE co.order_time >= (CURRENT_TIMESTAMP AT TIME ZONE \'UTC\') - INTERVAL \'24 hours\' ' +
            'AND COALESCE(kos.status, \'New\') NOT IN (\'Cancelled\', \'Done\') ' +
            'ORDER BY co.order_time ASC, co.order_id ASC LIMIT 100) ' +
            'UNION ALL (' +
            'SELECT co.order_id, co.order_time AT TIME ZONE \'UTC\' AS order_time, co.total_price, kos.status, kos.updated_at AS status_updated_at ' +
            'FROM customer_order co JOIN kitchen_order_status kos ON kos.order_id = co.order_id ' +
            'WHERE kos.status = \'Done\' AND kos.updated_at >= CURRENT_TIMESTAMP - INTERVAL \'1 hour\')' +
            ') ' +
            'SELECT q.order_id, q.order_time, q.total_price, q.status_updated_at, oi.menu_item_id, mi.item_name, ' +
            'oi.quantity, oi.unit_price, oi.customizations, q.status ' +
            'FROM kitchen_queue q ' +
            'JOIN order_item oi ON oi.order_id = q.order_id ' +
            'JOIN menu_item mi ON mi.menu_item_id = oi.menu_item_id ' +
            'ORDER BY q.order_time ASC, q.order_id ASC, oi.order_item_id ASC'
        );
        const ordersById = new Map();
        for (const row of result.rows) {
            const orderId = Number(row.order_id);
            if (!ordersById.has(orderId)) {
                ordersById.set(orderId, {
                    orderId,
                    orderTime: row.order_time,
                    statusUpdatedAt: row.status_updated_at,
                    total: Number(row.total_price).toFixed(2),
                    items: [],
                    status: row.status || 'New'
                });
            }
            ordersById.get(orderId).items.push({
                name: row.item_name,
                quantity: Number(row.quantity),
                unitPrice: Number(row.unit_price).toFixed(2),
                customizations: row.customizations || ''
            });
        }
        return res.json([...ordersById.values()]);
    } catch (error) {
        console.error('Could not load kitchen orders:', error);
        return res.status(500).json({ error: 'Could not load kitchen orders.' });
    }
});

app.patch('/api/kitchen/orders/:orderId/status', async (req, res) => {
    const orderId = Number(req.params.orderId);
    const { status } = req.body || {};
    if (!Number.isSafeInteger(orderId) || orderId < 1 || !kitchenOrderStatuses.has(status)) {
        return res.status(400).json({ error: 'Choose a valid order status.' });
    }
    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        const order = await client.query('SELECT order_id FROM customer_order WHERE order_id = $1 FOR UPDATE', [orderId]);
        if (!order.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Order not found.' }); }
        const previous = (await client.query('SELECT status FROM kitchen_order_status WHERE order_id = $1', [orderId])).rows[0]?.status;
        if (previous === 'Cancelled' && status !== 'Cancelled') {
            await client.query('ROLLBACK'); return res.status(409).json({ error: 'Cancelled orders cannot be reopened. Create a new order.' });
        }
        if (status === 'Cancelled') {
            const restored = await client.query('UPDATE order_inventory_usage SET restored = TRUE WHERE order_id = $1 AND restored = FALSE RETURNING inventory_item_id, quantity', [orderId]);
            for (const row of restored.rows.sort((a, b) => Number(a.inventory_item_id) - Number(b.inventory_item_id))) {
                await client.query('UPDATE inventory_item SET quantity_in_stock = quantity_in_stock + $1, stock_version = stock_version + 1 WHERE inventory_item_id = $2', [row.quantity, row.inventory_item_id]);
            }
        }
        const updated = await client.query(
            'INSERT INTO kitchen_order_status(order_id, status, updated_at) VALUES ($1, $2, CURRENT_TIMESTAMP) ' +
            'ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status, updated_at = CURRENT_TIMESTAMP RETURNING updated_at', [orderId, status]
        );
        await client.query('COMMIT');
        return res.json({ orderId, status, statusUpdatedAt: updated.rows[0].updated_at });
    } catch (error) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error('Could not update kitchen order:', error);
        return res.status(500).json({ error: 'Could not update the order.' });
    } finally { client?.release(); }
});

async function startServer() {
    const schema = fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
    await pool.query(schema);
    await pool.query(fs.readFileSync(path.join(__dirname, 'db', 'menu-sections.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, 'db', 'menu-item-deletion.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, 'db', 'menu-topping-options.sql'), 'utf8'));
    await pool.query(fs.readFileSync(path.join(__dirname, 'db', 'drink-cup-inventory.sql'), 'utf8'));
    app.listen(port, () => {
        console.log(`Example app listening at http://localhost:${port}`);
    });
}

if (require.main === module) {
    startServer().catch(error => {
        console.error('Could not initialize the database:', error);
        process.exit(1);
    });
}

module.exports = { app, pool };
