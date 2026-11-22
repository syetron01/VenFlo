-- ============================================================================
-- VenFlo — Migration 031: Billing Subscriptions & Payment Transactions
--
-- Adds subscription and paymenttransaction tables to support Premium plan
-- checkout, payment history, and future payment gateway integration
-- (e.g., PayMongo / Stripe) without altering the User.User_Tier contract.
-- ============================================================================

CREATE TABLE IF NOT EXISTS subscription (
    Sub_ID                  SERIAL PRIMARY KEY,
    User_ID                 INTEGER NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    Sub_Plan                VARCHAR(30) NOT NULL,
    Sub_Status              VARCHAR(30) NOT NULL DEFAULT 'active',
    Sub_Provider            VARCHAR(30) NOT NULL DEFAULT 'mock',
    Sub_ProviderRef         VARCHAR(150),
    Sub_AmountCentavos      INTEGER NOT NULL DEFAULT 0,
    Sub_Currency            VARCHAR(10) NOT NULL DEFAULT 'PHP',
    Sub_CurrentPeriodStart  TIMESTAMPTZ,
    Sub_CurrentPeriodEnd    TIMESTAMPTZ,
    Sub_CancelAtPeriodEnd   BOOLEAN NOT NULL DEFAULT FALSE,
    Sub_CreatedAt           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    Sub_UpdatedAt           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_user ON subscription (User_ID);
CREATE INDEX IF NOT EXISTS idx_subscription_status ON subscription (Sub_Status);

CREATE TABLE IF NOT EXISTS paymenttransaction (
    Pay_ID                  SERIAL PRIMARY KEY,
    User_ID                 INTEGER NOT NULL REFERENCES "User" (User_ID) ON DELETE CASCADE,
    Sub_ID                  INTEGER REFERENCES subscription(Sub_ID) ON DELETE SET NULL,
    Pay_Reference           VARCHAR(64) NOT NULL UNIQUE,
    Pay_Plan                VARCHAR(30) NOT NULL,
    Pay_Method              VARCHAR(30) NOT NULL,
    Pay_Provider            VARCHAR(30) NOT NULL DEFAULT 'mock',
    Pay_ProviderSessionId   VARCHAR(150),
    Pay_AmountCentavos      INTEGER NOT NULL,
    Pay_Currency            VARCHAR(10) NOT NULL DEFAULT 'PHP',
    Pay_Status              VARCHAR(30) NOT NULL DEFAULT 'pending',
    Pay_Meta                JSONB NOT NULL DEFAULT '{}'::jsonb,
    Pay_PaidAt              TIMESTAMPTZ,
    Pay_CreatedAt           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paymenttransaction_user ON paymenttransaction (User_ID);
CREATE INDEX IF NOT EXISTS idx_paymenttransaction_status ON paymenttransaction (Pay_Status);
