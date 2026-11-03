-- ============================================================================
-- VenFlo — Migration 029: Repair regulation notification deep links
--
-- The seeded regulatory notification pointed at /planner/kb/fire-codes, a
-- route that never existed. An unmatched planner path falls through to the
-- catch-all and lands on the dashboard, so "See Regulation" looked broken.
--
-- Repoint the link at the real KB route, addressing the rule the message is
-- about (Frcode_ID 1 — RA 9514 § 10.2.1 Minimum Exit Width) through the
-- page's existing ?article=<Frcode_ID> deep link. Any other row carrying the
-- dead prefix lands on the reference list instead.
-- ============================================================================

UPDATE notification
   SET notif_actionlink = '/planner/regulations/fire-codes?article=1'
 WHERE notif_actionlink = '/planner/kb/fire-codes';

UPDATE notification
   SET notif_actionlink = '/planner/regulations/fire-codes'
 WHERE notif_actionlink LIKE '/planner/kb/%';
