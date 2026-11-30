-- Keep the item ID and name for order history while freeing its menu name and section.
DO $migration$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('boba.menu_item_deletion.v1'));
    IF EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = 'menu_item'::regclass AND attname = 'deleted_at' AND NOT attisdropped
    ) THEN
        RETURN;
    END IF;

    ALTER TABLE menu_item
        ADD COLUMN deleted_at TIMESTAMPTZ,
        ALTER COLUMN section_id DROP NOT NULL,
        ADD CONSTRAINT menu_item_active_section_check CHECK (deleted_at IS NOT NULL OR section_id IS NOT NULL),
        DROP CONSTRAINT menu_item_item_name_key;
    CREATE UNIQUE INDEX menu_item_active_name_idx ON menu_item (item_name) WHERE deleted_at IS NULL;
END
$migration$;
