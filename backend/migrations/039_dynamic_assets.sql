-- ============================================================================
-- VenFlo — Migration 039: Dynamic Assets & Per-Placement Configuration
--
-- 1. Adds nullable JSONB column AsstP_Config on assetplacement so dynamic
--    assets (tables with configurable chair counts, etc.) persist per-instance
--    settings such as {"chairs": 8, "headChairs": true}.
-- 2. Seeds the 4 bare (no-chair) Dynamic Assets: Round Table, Rectangular
--    Table, Square Table, and Oval Table under category "Dynamic Assets".
-- ============================================================================

ALTER TABLE assetplacement
    ADD COLUMN IF NOT EXISTS AsstP_Config JSONB NULL;

DO $$
DECLARE
    admin_id INTEGER;
BEGIN
    SELECT User_ID INTO admin_id FROM "User" WHERE User_Type = 'admin' ORDER BY User_ID LIMIT 1;
    IF admin_id IS NULL THEN
        SELECT User_ID INTO admin_id FROM "User" ORDER BY User_ID LIMIT 1;
    END IF;

    IF admin_id IS NOT NULL THEN
        INSERT INTO asset (
            Asset_Name, Asset_Category, Asset_Width, Asset_Length,
            Asset_Color, Asset_ArtworkKey, Asset_IsPro, Asset_CreatedBy
        )
        SELECT v.name, 'Dynamic Assets', v.w, v.l, v.color, v.art_key, FALSE, admin_id
        FROM (VALUES
            ('Round Table',       1.5, 1.5, '#8B5A2B', 'dynamic-round-table'),
            ('Rectangular Table', 2.4, 0.9, '#9C6644', 'dynamic-rectangular-table'),
            ('Square Table',      1.2, 1.2, '#8B5A2B', 'dynamic-square-table'),
            ('Oval Table',        2.4, 1.2, '#9C6644', 'dynamic-oval-table')
        ) AS v(name, w, l, color, art_key)
        WHERE NOT EXISTS (
            SELECT 1 FROM asset a WHERE a.Asset_ArtworkKey = v.art_key
        );
    END IF;
END $$;
