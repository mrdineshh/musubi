-- V86: Home page preferences, one row per person.
--
-- The Dashboard page became Home. Each person can choose which Home sections they see and in what order, which quick
-- action buttons are shown, after how many days without anything logged a deal counts as stalled, and (for managers)
-- which of the teams they manage the team switcher goes through. A person with no row gets their role's defaults.
-- Values are short codes checked by the application (HomePreferenceService); team_ids holds team ids separated by commas,
-- empty meaning every team the person manages.

CREATE TABLE IF NOT EXISTS user_home_preferences (
    user_id         UUID          PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    section_order   VARCHAR(200)  NOT NULL,
    hidden_sections VARCHAR(200)  NOT NULL DEFAULT '',
    quick_actions   VARCHAR(300)  NOT NULL DEFAULT '',
    stalled_days    INTEGER       NOT NULL DEFAULT 14 CHECK (stalled_days IN (7, 14, 30)),
    team_ids        TEXT          NOT NULL DEFAULT '',
    updated_at      TIMESTAMP     NOT NULL DEFAULT now()
);
