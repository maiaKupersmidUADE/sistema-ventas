PRAGMA foreign_keys = ON;

CREATE TABLE tenants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    password_iterations INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE memberships (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'cashier')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (tenant_id, user_id)
);

CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_sessions_expiration ON sessions(expires_at);

CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (tenant_id, name),
    UNIQUE (tenant_id, id)
);

CREATE TABLE products (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    category_id TEXT,
    name TEXT NOT NULL,
    description TEXT,
    price_ars INTEGER NOT NULL CHECK (price_ars >= 0),
    stock_quantity INTEGER CHECK (stock_quantity IS NULL OR stock_quantity >= 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id, category_id) REFERENCES categories(tenant_id, id),
    UNIQUE (tenant_id, id)
);
CREATE INDEX idx_products_tenant_active ON products(tenant_id, active);

CREATE TABLE cash_sessions (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    opened_by TEXT NOT NULL REFERENCES users(id),
    closed_by TEXT REFERENCES users(id),
    shift TEXT NOT NULL CHECK (shift IN ('day', 'night')),
    opening_amount_ars INTEGER NOT NULL CHECK (opening_amount_ars >= 0),
    closing_amount_ars INTEGER CHECK (closing_amount_ars IS NULL OR closing_amount_ars >= 0),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    opened_at TEXT NOT NULL DEFAULT (datetime('now')),
    closed_at TEXT,
    UNIQUE (tenant_id, id)
);
CREATE INDEX idx_cash_sessions_tenant_status ON cash_sessions(tenant_id, status);

CREATE TABLE sales (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    cash_session_id TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'voided')),
    subtotal_ars INTEGER NOT NULL CHECK (subtotal_ars >= 0),
    discount_ars INTEGER NOT NULL DEFAULT 0 CHECK (discount_ars >= 0),
    extra_ars INTEGER NOT NULL DEFAULT 0 CHECK (extra_ars >= 0),
    total_ars INTEGER NOT NULL CHECK (total_ars >= 0),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'debit', 'credit', 'transfer')),
    received_ars INTEGER NOT NULL CHECK (received_ars >= 0),
    change_ars INTEGER NOT NULL DEFAULT 0 CHECK (change_ars >= 0),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions(tenant_id, id),
    UNIQUE (tenant_id, id)
);
CREATE INDEX idx_sales_tenant_created ON sales(tenant_id, created_at);

CREATE TABLE sale_items (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    sale_id TEXT NOT NULL,
    product_id TEXT,
    product_name_snapshot TEXT NOT NULL,
    unit_price_ars INTEGER NOT NULL CHECK (unit_price_ars >= 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    line_total_ars INTEGER NOT NULL CHECK (line_total_ars >= 0),
    FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id),
    FOREIGN KEY (tenant_id, product_id) REFERENCES products(tenant_id, id)
);

CREATE TABLE cash_movements (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    cash_session_id TEXT NOT NULL,
    created_by TEXT NOT NULL REFERENCES users(id),
    type TEXT NOT NULL CHECK (type IN ('withdrawal', 'cash_adjustment')),
    amount_ars INTEGER NOT NULL CHECK (amount_ars > 0),
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions(tenant_id, id)
);

CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    user_id TEXT REFERENCES users(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_audit_tenant_created ON audit_log(tenant_id, created_at);
