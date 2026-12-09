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

DELETE FROM menu_item_ingredient AS recipe
USING inventory_item AS legacy
WHERE recipe.inventory_item_id = legacy.inventory_item_id
  AND legacy.item_type = 'supply'
  AND lower(btrim(legacy.item_name)) = 'cups';

DELETE FROM inventory_item
WHERE item_type = 'supply' AND lower(btrim(item_name)) = 'cups';

-- Water has no size picker and uses one regular cup when ordered.
INSERT INTO menu_item_ingredient (menu_item_id, inventory_item_id, quantity_required)
SELECT water.menu_item_id, cup.inventory_item_id, 1
FROM menu_item AS water
CROSS JOIN inventory_item AS cup
WHERE lower(btrim(water.item_name)) = 'water'
  AND cup.item_name = '12 oz Cups'
  AND NOT EXISTS (
      SELECT 1 FROM menu_item_ingredient AS recipe WHERE recipe.menu_item_id = water.menu_item_id
  )
ON CONFLICT (menu_item_id, inventory_item_id) DO NOTHING;

COMMIT;
