# VenFlo asset artwork

Run `node tools/asset-artwork/build.mjs` from the repository root to regenerate
the identical web/mobile catalog and standalone SVG files.

Furniture is derived from Kenney's **Furniture Kit**, downloaded from
https://kenney.nl/assets/furniture-kit on 2026-10-10. The four original OBJ/MTL
sources and the pack's CC0 license are preserved in `sources/`. The generator
projects their X/Z surfaces into an overhead drawing, adds seams for readability,
and adapts proportions to the seeded catalog. Round tabletops use a smoothed
circular silhouette. Source sizes do not override physical dimensions.
Cocktail tables share the round tabletop;
height is outside this 2D view. The chair is a generic chair silhouette.

Stages, booth, registration counter, buffet, and safety symbols are original
VenFlo SVG illustrations. Safety graphics are orientation aids, not certified
printable signage. There are no external requests when a plan is rendered.

Assets have optional `Asset_ArtworkKey` and `Asset_ArtworkImage` fields.
Admin uploads accept SVG, PNG, JPEG and WebP. Raster images are normalized to
PNG; SVGs are preserved as sanitized vector data URLs, stored once on the catalog
row. `/canvas/artwork` validates uploads before the admin sees a preview, and
create/update validate them again before persistence. SVGs may use static shapes,
text, gradients, clipping, masks, internal references, simple class/ID styles and
static filter effects (drop shadows, blurs, color filtering and merging). Scripts,
event handlers, external resources, embedded or linked images, animation and
foreign HTML are rejected. Export a plain SVG when an editor uses other effects.
SVGs are limited to 1 MB; raster uploads to 8 MB before normalization.
They are decorative: footprints, position, rotation, capacity and behavioral
rules continue to drive the spatial engines. A selected item shows the full
rectangular footprint the engines measure. Unknown artwork uses the existing
colored footprint. Known legacy names resolve to the built-in catalog until
migration `023_asset_artwork.sql` assigns stable keys.

Apply the new migration with the normal backend database migration workflow
before starting the updated API. Persist `backend/media` independently only
for venue photos; artwork is stored in PostgreSQL and needs no media service.

With the web dev server running, open `/asset-preview.html` to review the whole
catalog, rotate and drag an asset, verify PNG export, or inspect the admin form.
This development entry is excluded from the production build.
