-- Make first-tenant bootstrap atomic: concurrent setup requests cannot create multiple initial tenants.
CREATE TABLE bootstrap_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    completed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Existing local/remote installations are already initialized and must not be bootstrapped again.
INSERT INTO bootstrap_state (id)
SELECT 1 WHERE EXISTS (SELECT 1 FROM tenants);
