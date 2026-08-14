-- 005_flow_analytics_metrics.sql
-- Extends FlowAnalyticsReport with RSET/ASET, crowd reach %, and bottleneck stats
-- required by GOAL4 ("Simulation run on a loaded layout produces: congestion heatmap
-- image, peak-bottleneck stats, RSET vs ASET values; persisted as a FlowAnalyticsReport").

ALTER TABLE flowanalyticsreport
    ADD COLUMN IF NOT EXISTS far_rset              FLOAT,
    ADD COLUMN IF NOT EXISTS far_aset              FLOAT,
    ADD COLUMN IF NOT EXISTS far_crowdreachpercent FLOAT,
    ADD COLUMN IF NOT EXISTS far_bottleneck        JSONB;
