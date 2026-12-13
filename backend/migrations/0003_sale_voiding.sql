ALTER TABLE sales ADD COLUMN voided_by TEXT REFERENCES users(id);
ALTER TABLE sales ADD COLUMN voided_at TEXT;
ALTER TABLE sales ADD COLUMN void_reason TEXT;
CREATE INDEX idx_sales_tenant_cash ON sales(tenant_id, cash_session_id, created_at);
