const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../index');
const { toppingPrices, extraToppingRecipes } = require('../lib/menu-toppings');
const groups = require('./menu-consolidation-data');

async function readPlan(client) {
    const { rows } = await client.query(
        "SELECT menu_item_id, item_name, section_id, deleted_at, to_jsonb(m)->'extra_toppings' AS extra_toppings FROM menu_item m"
    );
    const active = new Map(rows.filter(item => !item.deleted_at).map(item => [item.item_name.toLowerCase(), item]));
    const knownNames = new Set(rows.map(item => item.item_name.toLowerCase()));
    return groups.flatMap(group => {
        const variants = group.variants.map(name => active.get(name.toLowerCase())).filter(Boolean);
        const base = active.get(group.base.toLowerCase());
        const toppings = group.toppings.filter(topping => !base?.extra_toppings?.includes(topping));
        const hasKnownVariants = group.variants.some(name => knownNames.has(name.toLowerCase()));
        if (!variants.length && !(base && toppings.length && hasKnownVariants)) return [];
        const template = group.from && active.get(group.from.toLowerCase());
        if (!base && !template) throw new Error(`No base recipe for ${group.base}.`);
        return [{ ...group, base, template, variants, toppings, name: group.base }];
    });
}

async function copyBase(client, group) {
    const { rows: [item] } = await client.query(
        'INSERT INTO menu_item (menu_item_id, item_name, current_price, section_id) ' +
        'SELECT COALESCE(max(menu_item_id), 0) + 1, $1, $2, ' +
        'COALESCE((SELECT section_id FROM menu_section WHERE name = $4), $3) FROM menu_item RETURNING menu_item_id',
        [group.name, group.price, group.template.section_id, group.section ?? null]
    );
    const { rowCount } = await client.query(
        'INSERT INTO menu_item_ingredient (menu_item_id, inventory_item_id, quantity_required) ' +
        'SELECT $1, r.inventory_item_id, r.quantity_required FROM menu_item_ingredient r ' +
        'JOIN inventory_item i USING (inventory_item_id) WHERE r.menu_item_id = $2 AND i.item_name <> $3',
        [item.menu_item_id, group.template.menu_item_id, group.remove]
    );
    if (!rowCount) throw new Error(`Missing recipe for ${group.name}.`);
    return item;
}

async function applyPlan(client, plan) {
    const requiredIngredients = [...new Set(plan.flatMap(group =>
        group.toppings.flatMap(topping => {
            if (!toppingPrices.has(topping)) throw new Error(`Unknown topping ${topping}.`);
            return Object.keys(extraToppingRecipes[topping] ?? {});
        })
    ))];
    const { rows } = await client.query('SELECT item_name FROM inventory_item WHERE item_name = ANY($1::text[])', [requiredIngredients]);
    const inventoryNames = new Set(rows.map(row => row.item_name));
    const missing = requiredIngredients.filter(name => !inventoryNames.has(name));
    if (missing.length) throw new Error(`Missing topping ingredients: ${missing.join(', ')}.`);

    for (const group of plan) {
        const base = group.base ?? await copyBase(client, group);
        if (group.toppings.length) {
            await client.query(
                'UPDATE menu_item SET extra_toppings = ARRAY(SELECT DISTINCT unnest(extra_toppings || $2::text[])) WHERE menu_item_id = $1',
                [base.menu_item_id, group.toppings]
            );
        }
        if (group.variants.length) {
            await client.query(
                'UPDATE menu_item SET deleted_at = CURRENT_TIMESTAMP, section_id = NULL WHERE menu_item_id = ANY($1::int[])',
                [group.variants.map(item => item.menu_item_id)]
            );
        }
    }
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
        throw new Error('Usage: node db/consolidate-menu.js [--apply]');
    }
    const apply = args[0] === '--apply';
    const client = await pool.connect();
    try {
        if (apply) await client.query(fs.readFileSync(path.join(__dirname, 'menu-topping-options.sql'), 'utf8'));
        await client.query(apply ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        if (apply) await client.query('LOCK TABLE inventory_item, menu_item IN SHARE ROW EXCLUSIVE MODE');
        const plan = await readPlan(client);
        if (apply) await applyPlan(client, plan);
        await client.query('COMMIT');
        console.log(JSON.stringify({
            applied: apply,
            bases: plan.map(group => group.name),
            newBases: plan.filter(group => !group.base).map(group => group.name),
            variantsConsolidated: plan.reduce((total, group) => total + group.variants.length, 0)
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
        console.error('Menu consolidation failed:', error.message);
        process.exitCode = 1;
    }).finally(() => pool.end());
}
