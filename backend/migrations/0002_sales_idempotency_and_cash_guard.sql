-- Idempotency prevents duplicate sales when a client retries after a timeout.
ALTER TABLE sales ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX idx_sales_tenant_request ON sales(tenant_id, request_id) WHERE request_id IS NOT NULL;

-- A tenant can have only one active cash drawer at a time.
CREATE UNIQUE INDEX idx_cash_one_open_per_tenant ON cash_sessions(tenant_id) WHERE status = 'open';
