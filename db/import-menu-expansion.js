const { pool } = require('../index');
const catalog = require('./menu-expansion-data');

const key = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');

async function planImport(client) {
    const sections = (await client.query('SELECT section_id, name, display_order FROM menu_section')).rows;
    const menu = (await client.query('SELECT menu_item_id, item_name, section_id, deleted_at FROM menu_item')).rows;
    const inventory = (await client.query(
        'SELECT inventory_item_id, item_name, quantity_in_stock FROM inventory_item'
    )).rows;

    const sectionIds = new Map(sections.map(section => [key(section.name), section.section_id]));
    // Keep historical deletions and preserve existing recipes, prices and seasonal flags.
    const existingNames = new Set(menu.map(item => key(item.item_name)));
    const items = catalog.items.filter(item => !existingNames.has(key(item.name)));
    const missingSections = catalog.sections.filter(section => !sectionIds.has(key(section.name)));
    const inventoryByName = new Map(inventory.map(item => [item.item_name.toLowerCase(), item]));
    const requirements = new Set(items.flatMap(item => Object.keys(item.recipe)));
    const definitions = new Map(catalog.newIngredients.map(item => [item.name, item]));
    const missingIngredients = [...requirements].filter(name => !inventoryByName.has(name.toLowerCase())).map(name => {
        if (!definitions.has(name)) throw new Error(`The database is missing the base ingredient "${name}".`);
        return definitions.get(name);
    });
    const destinations = new Map(catalog.items.map(item => [key(item.name), item.section]));
    const requestedMoves = new Set(['Mango Matcha Smoothie', 'Taro Cherry Boba Milk Tea', 'Taro Thai Milk Tea',
        'Autumn Pumpkin Soup', 'Pumpkin Pie', ...catalog.classicMoves].map(key));
    const moves = menu.filter(item =>
        item.section_id === sectionIds.get(key(catalog.specialtySection)) || requestedMoves.has(key(item.item_name)))
        .map(item => ({ ...item, targetSection: destinations.get(key(item.item_name)) || catalog.classicSection }));
    const readyCount = items.filter(item => Object.entries(item.recipe).every(([name, quantity]) =>
        Number(inventoryByName.get(name.toLowerCase())?.quantity_in_stock ?? 0) >= quantity)).length;

    return { sections, sectionIds, items, missingSections, inventoryByName, missingIngredients, moves, readyCount };
}

async function applyImport(client, plan) {
    let lastOrder = Math.max(0, ...plan.sections.map(section => section.display_order));
    for (const section of plan.missingSections) {
        const isClassic = section.name === catalog.classicSection;
        if (isClassic) {
            await client.query('UPDATE menu_section SET display_order = display_order + 1');
            lastOrder++;
        }
        const { rows } = await client.query(
            'INSERT INTO menu_section (name, description, display_order) VALUES ($1, $2, $3) RETURNING section_id',
            [section.name, section.description, isClassic ? 1 : ++lastOrder]
        );
        plan.sectionIds.set(key(section.name), rows[0].section_id);
    }
    for (const item of plan.moves) {
        await client.query('UPDATE menu_item SET section_id = $1 WHERE menu_item_id = $2',
            [plan.sectionIds.get(key(item.targetSection)), item.menu_item_id]);
    }
    const specialtyId = plan.sectionIds.get(key(catalog.specialtySection));
    if (specialtyId) {
        await client.query('DELETE FROM menu_section WHERE section_id = $1', [specialtyId]);
    }

    const { rows: [inventoryMax] } = await client.query(
        'SELECT GREATEST(COALESCE(MAX(inventory_item_id), 0), 0) AS id FROM inventory_item'
    );
    let inventoryId = inventoryMax.id;
    for (const ingredient of plan.missingIngredients) {
        const { rows } = await client.query(
            'INSERT INTO inventory_item (inventory_item_id, item_name, item_type, quantity_in_stock, unit) ' +
            'VALUES ($1, $2, $3, 0, $4) RETURNING inventory_item_id, item_name',
            [++inventoryId, ingredient.name, ingredient.type, ingredient.unit]
        );
        plan.inventoryByName.set(ingredient.name.toLowerCase(), rows[0]);
    }

    if (!plan.items.length) return;
    const { rows: [menuMax] } = await client.query(
        'SELECT GREATEST(COALESCE(MAX(menu_item_id), 0), 0) AS id FROM menu_item'
    );
    let menuId = menuMax.id;
    const products = [];
    const recipes = [];
    for (const item of plan.items) {
        products.push({ id: ++menuId, name: item.name, price: item.price, seasonal: item.seasonal,
            section_id: plan.sectionIds.get(key(item.section)) });
        for (const [name, quantity] of Object.entries(item.recipe)) {
            recipes.push({ menu_id: menuId, inventory_id: plan.inventoryByName.get(name.toLowerCase()).inventory_item_id, quantity });
        }
    }
    await client.query(
        'INSERT INTO menu_item (menu_item_id, item_name, current_price, is_seasonal, section_id) ' +
        'SELECT id, name, price, seasonal, section_id FROM jsonb_to_recordset($1) ' +
        'AS p(id integer, name text, price numeric, seasonal boolean, section_id integer)',
        [JSON.stringify(products)]
    );
    await client.query(
        'INSERT INTO menu_item_ingredient (menu_item_id, inventory_item_id, quantity_required) ' +
        'SELECT menu_id, inventory_id, quantity FROM jsonb_to_recordset($1) ' +
        'AS r(menu_id integer, inventory_id integer, quantity numeric)',
        [JSON.stringify(recipes)]
    );
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
        throw new Error('Usage: node db/import-menu-expansion.js [--apply]');
    }
    const apply = args[0] === '--apply';
    const client = await pool.connect();
    try {
        await client.query(apply ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        if (apply) await client.query('LOCK TABLE inventory_item, menu_item, menu_section IN SHARE ROW EXCLUSIVE MODE');
        const plan = await planImport(client);
        if (apply) await applyImport(client, plan);
        await client.query('COMMIT');
        console.log(JSON.stringify({
            applied: apply,
            sectionsAdded: plan.missingSections.map(section => section.name),
            itemsAdded: plan.items.length,
            itemsAvailable: plan.readyCount,
            itemsSoldOut: plan.items.length - plan.readyCount,
            itemsMoved: plan.moves.map(item => ({ name: item.item_name, section: item.targetSection })),
            ingredientsAddedAtZero: plan.missingIngredients.map(item => item.name)
        }, null, 2));
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
    } finally {
        client.release();
    }
}

if (require.main === module) {
    main().catch(error => {
        console.error('Menu import failed:', error.message);
        process.exitCode = 1;
    }).finally(() => pool.end());
}
