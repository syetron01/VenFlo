-- ============================================================================
-- VenFlo — Migration 035: Gemini API usage log
--
-- Records every outbound Gemini API call (assistant + venue/blueprint capture)
-- with token counts from usageMetadata, HTTP status, and duration so the
-- System Admin dashboard can report real consumed API requests and tokens.
-- ============================================================================

CREATE TABLE IF NOT EXISTS geminiusagelog (
    GemU_ID               SERIAL PRIMARY KEY,
    GemU_Model            VARCHAR(100) NOT NULL,
    GemU_Feature          VARCHAR(50) NOT NULL,
    GemU_Operation        VARCHAR(80) NOT NULL,
    GemU_Status           VARCHAR(30) NOT NULL DEFAULT 'success',
    GemU_HttpStatus       INTEGER NULL,
    GemU_PromptTokens     INTEGER NOT NULL DEFAULT 0,
    GemU_CandidatesTokens INTEGER NOT NULL DEFAULT 0,
    GemU_TotalTokens      INTEGER NOT NULL DEFAULT 0,
    GemU_DurationMs       INTEGER NOT NULL DEFAULT 0,
    GemU_CreatedAt        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_geminiusagelog_created_at
    ON geminiusagelog (GemU_CreatedAt DESC);

CREATE INDEX IF NOT EXISTS idx_geminiusagelog_feature
    ON geminiusagelog (GemU_Feature);
