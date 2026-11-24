-- ============================================================================
-- VenFlo — Migration 034: Point Fire Code Source Documents to Bundled Endpoint
--
-- Repoints stale external bfp.gov.ph upload links (blocked/404) to VenFlo's
-- bundled RA 9514 PDF served from /kb/source-documents/ra-9514.
-- ============================================================================

UPDATE firecodearticle
   SET frca_sourceurl = '/kb/source-documents/ra-9514'
 WHERE frca_sourceurl IS NULL
    OR frca_sourceurl = ''
    OR frca_sourceurl LIKE '%bfp.gov.ph/wp-content/uploads/2019/10/RA-9514-RIRR-2019.pdf%';
