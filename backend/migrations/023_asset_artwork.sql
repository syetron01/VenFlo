-- Artwork references are separate from dimensions and simulation behavior.
ALTER TABLE asset ADD COLUMN IF NOT EXISTS Asset_ArtworkKey VARCHAR(60);
ALTER TABLE asset ADD COLUMN IF NOT EXISTS Asset_ArtworkImage TEXT;
UPDATE asset SET Asset_ArtworkKey = CASE Asset_Name
    WHEN 'Round Table (6-seater)' THEN 'round-table'
    WHEN 'Rectangular Table (8-seater)' THEN 'rectangular-table'
    WHEN 'Folding Chair' THEN 'folding-chair'
    WHEN 'VIP Lounge Sofa' THEN 'lounge-sofa'
    WHEN 'Cocktail High Table' THEN 'cocktail-table'
    WHEN 'Stage Platform (Small)' THEN 'stage-small'
    WHEN 'Stage Platform (Large)' THEN 'stage-large'
    WHEN 'Exhibition Booth (3x3m)' THEN 'exhibition-booth'
    WHEN 'Registration Desk' THEN 'registration-desk'
    WHEN 'Buffet Station' THEN 'buffet-station'
    WHEN 'Emergency Exit Sign' THEN 'exit-sign'
    WHEN 'Fire Extinguisher Station' THEN 'extinguisher'
    WHEN 'Directional Signage' THEN 'direction-sign'
END WHERE Asset_ArtworkKey IS NULL AND Asset_ArtworkImage IS NULL;
