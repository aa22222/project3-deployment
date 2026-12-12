BEGIN;

LOCK TABLE customer_order IN EXCLUSIVE MODE;
LOCK TABLE inventory_item IN SHARE ROW EXCLUSIVE MODE;

-- Legacy recipes counted one Ice unit as one serving, now measured as 0.10 kg.
UPDATE menu_item_ingredient AS recipe
SET quantity_required = recipe.quantity_required * 0.1
FROM inventory_item AS ice
WHERE recipe.inventory_item_id = ice.inventory_item_id
  AND ice.item_name = 'Ice' AND ice.unit = 'units';

UPDATE order_inventory_usage AS usage
SET quantity = usage.quantity * 0.1
FROM inventory_item AS ice
WHERE usage.inventory_item_id = ice.inventory_item_id
  AND ice.item_name = 'Ice' AND ice.unit = 'units';

UPDATE inventory_item
SET quantity_in_stock = quantity_in_stock * 0.1,
    reorder_level = reorder_level * 0.1,
    stock_version = stock_version + 1,
    unit = 'kg'
WHERE item_name = 'Ice' AND unit = 'units';

INSERT INTO inventory_item (inventory_item_id, item_name, item_type, quantity_in_stock, unit)
SELECT (SELECT COALESCE(MAX(inventory_item_id), 0) + 1 FROM inventory_item), 'Ice', 'ingredient', 0, 'kg'
WHERE NOT EXISTS (SELECT 1 FROM inventory_item WHERE item_name = 'Ice');

COMMIT;
