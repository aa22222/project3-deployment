BEGIN;

LOCK TABLE inventory_item IN SHARE ROW EXCLUSIVE MODE;

WITH desired(item_name, item_type, unit) AS (
    VALUES ('12 oz Cups', 'supply', 'cups'), ('16 oz Cups', 'supply', 'cups')
),
missing AS (
    SELECT desired.item_name, desired.item_type, desired.unit,
           row_number() OVER (ORDER BY desired.item_name)::INTEGER AS row_number
    FROM desired
    WHERE NOT EXISTS (
        SELECT 1 FROM inventory_item WHERE inventory_item.item_name = desired.item_name
    )
),
next_id AS (
    SELECT COALESCE(MAX(inventory_item_id), 0) AS id FROM inventory_item
)
INSERT INTO inventory_item (inventory_item_id, item_name, item_type, quantity_in_stock, unit)
SELECT next_id.id + missing.row_number, missing.item_name, missing.item_type, 0, missing.unit
FROM missing CROSS JOIN next_id;

COMMIT;
