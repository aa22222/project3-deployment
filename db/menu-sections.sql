-- One-time migration of the existing menu grouping into editable records.
DO $migration$
BEGIN
    -- Startup and a manual migration can run at the same time.
    PERFORM pg_advisory_xact_lock(hashtext('boba.menu_sections.v1'));
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'menu_item'::regclass AND attname = 'section_id' AND NOT attisdropped
    ) THEN
        RETURN;
    END IF;

    CREATE TABLE menu_section (
        section_id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        name VARCHAR(200) NOT NULL CHECK (btrim(name) <> ''),
        description VARCHAR(500) NOT NULL DEFAULT '',
        display_order INTEGER NOT NULL CHECK (display_order > 0)
    );
    CREATE UNIQUE INDEX menu_section_name_idx ON menu_section (lower(name));

    INSERT INTO menu_section (name, description, display_order) VALUES
        ('Milk Teas / Classic Milk Teas', 'Classic teas, creamy favorites, and house milk tea staples.', 1),
        ('Fresh Milk / Latte Series', 'Fresh milk drinks made with tea, matcha, or other flavors.', 2),
        ('Fruit Teas / Flavored Teas', 'Bright, refreshing teas with fruit flavors.', 3),
        ('Slushes / Smoothies / Ice-Blended', 'Cold, blended drinks with a smooth, icy texture.', 4),
        ('Signature / Specialty Drinks', 'House specialties and other featured drinks.', 5),
        ('Toppings & Add-Ons', 'Extras to customize your drink.', 6),
        ('Snacks & Bites', 'Food and small bites.', 7);

    ALTER TABLE menu_item ADD COLUMN section_id INTEGER;

    -- Rule precedence matches the former name classifier. Future edits use the foreign key.
    WITH existing_items AS (
        SELECT menu_item_id, lower(item_name) COLLATE "C" AS name FROM menu_item
    ), assignments AS (
        SELECT menu_item_id, CASE
            WHEN name ~ '\y(banh mi|popcorn chicken|mochi|soup|pie|cake|cookie|pastry|sandwich|salad|snack|egg waffle|waffle)\y' THEN 7
            WHEN name ~ '\y(tapioca pearls?|popping boba|crystal boba|herbal jelly|egg pudding|topping|add[- ]?on)\y' THEN 6
            WHEN name ~ '\y(slush|smoothie|frappe|frappuccino|milkshake|ice[- ]blended|blended)\y' THEN 4
            WHEN name ~ '\y(mango|peach|kiwi|passion ?fruit|lychee|strawberry|lemon|grape|watermelon|pineapple|fruit)\y'
                AND name ~ '\y(tea|green|black|oolong)\y' THEN 3
            WHEN name ~ '\y(fresh milk|latte|matcha milk|ube milk|milk with boba)\y' THEN 2
            WHEN name ~ '\y(signature|special|specialty|cheese foam|creama|mojito|seasonal|limited)\y' THEN 5
            WHEN name ~ '\y(milk tea|brown sugar|thai tea|taro|classic milk|oolong milk|black milk|green milk)\y' THEN 1
            ELSE 5
        END AS display_order
        FROM existing_items
    )
    UPDATE menu_item AS item
    SET section_id = section.section_id
    FROM assignments JOIN menu_section AS section USING (display_order)
    WHERE item.menu_item_id = assignments.menu_item_id;

    ALTER TABLE menu_item
        ALTER COLUMN section_id SET NOT NULL,
        ADD CONSTRAINT menu_item_section_fk FOREIGN KEY (section_id)
            REFERENCES menu_section(section_id) ON DELETE RESTRICT;
    CREATE INDEX menu_item_section_idx ON menu_item(section_id);
END
$migration$;
