-- Rename the seeded "Emergency Response Brief" brand to "Share Layout".
--
-- 010_kb_content.sql already ran on live databases, so its seeded strings are
-- corrected here rather than by editing an applied migration. Text-targeted
-- and idempotent: rows are only touched while the old brand is present.

UPDATE FireCodeArticle
   SET FrcA_HowChecked = REPLACE(FrcA_HowChecked, 'Emergency Response Brief', 'Share Layout')
 WHERE FrcA_Title = 'Posted Evacuation Diagram'
   AND FrcA_HowChecked LIKE '%Emergency Response Brief%';

UPDATE GuidelineItem
   SET CmpI_Text = REPLACE(CmpI_Text, 'Emergency Response Brief', 'Share Layout')
 WHERE CmpI_Text LIKE '%Emergency Response Brief%';

UPDATE GuidelineItem
   SET CmpI_Detail = REPLACE(CmpI_Detail, 'Emergency Response Brief', 'Share Layout')
 WHERE CmpI_Detail LIKE '%Emergency Response Brief%';
