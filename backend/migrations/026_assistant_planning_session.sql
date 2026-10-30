-- Migration 026: Conversational planning session for the Layout Assistant
-- Stores stable event-planning facts as columns and flexible preferences,
-- pending layout proposals, and recent conversation messages as JSONB.

CREATE TABLE IF NOT EXISTS assistantplanningsession (
    AsstS_ID                SERIAL PRIMARY KEY,
    Proj_ID                 INTEGER NOT NULL UNIQUE REFERENCES project(Proj_ID) ON DELETE CASCADE,
    AsstS_EventType         VARCHAR(100) NULL,
    AsstS_AttendeeCount     INTEGER NULL,
    AsstS_SeatingPreference VARCHAR(100) NULL,
    AsstS_AwaitingQuestion  VARCHAR(80) NULL,
    AsstS_Preferences       JSONB NOT NULL DEFAULT '{}'::jsonb,
    AsstS_PendingProposal   JSONB NULL,
    AsstS_Messages          JSONB NOT NULL DEFAULT '[]'::jsonb,
    AsstS_CreatedAt         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    AsstS_UpdatedAt         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assistantplanningsession_proj_id
    ON assistantplanningsession (Proj_ID);
