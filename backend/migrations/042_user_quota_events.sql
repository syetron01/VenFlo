-- ============================================================================
-- VenFlo — Migration 042: Append-only monthly Premium quota usage events
--
-- Records countable Premium usage events (venue captures, blueprint
-- generations, heuristic Auto-Fix runs, crowd simulations, PDF exports) so
-- deleting projects/runs cannot reset or spoof monthly plan limits.
-- ============================================================================

CREATE TABLE IF NOT EXISTS userquotaevent (
    QuotaEv_ID        SERIAL PRIMARY KEY,
    User_ID           INTEGER NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    QuotaEv_Key       VARCHAR(48) NOT NULL,
    QuotaEv_Amount    INTEGER NOT NULL DEFAULT 1,
    QuotaEv_CreatedAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_userquotaevent_user_key_created
    ON userquotaevent (User_ID, QuotaEv_Key, QuotaEv_CreatedAt DESC);
