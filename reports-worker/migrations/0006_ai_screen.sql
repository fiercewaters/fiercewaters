-- The AI description check (src/ai.js) stores its verdict once, when the report is sent, with the
-- conditions it noticed. screened_by is 'ai' for those rows; older rows and fallbacks use the rules.
ALTER TABLE reports ADD COLUMN notes TEXT;
ALTER TABLE reports ADD COLUMN screened_by TEXT;
