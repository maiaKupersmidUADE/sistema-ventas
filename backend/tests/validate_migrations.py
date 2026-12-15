import pathlib
import sqlite3

root = pathlib.Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")

migrations = sorted((root / "migrations").glob("*.sql"))
for migration in migrations:
    db.executescript(migration.read_text(encoding="utf-8"))

# Existing databases with a tenant must be marked as already bootstrapped by migration 0007.
legacy_db = sqlite3.connect(":memory:")
for migration in migrations:
    if migration.name != "0007_atomic_initial_setup.sql":
        legacy_db.executescript(migration.read_text(encoding="utf-8"))
legacy_db.execute("INSERT INTO tenants (id, name, slug) VALUES ('legacy-tenant', 'Comercio existente', 'existente')")
legacy_db.executescript((root / "migrations" / "0007_atomic_initial_setup.sql").read_text(encoding="utf-8"))
assert legacy_db.execute("SELECT COUNT(*) FROM bootstrap_state WHERE id = 1").fetchone()[0] == 1

indexes = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
assert {"idx_sales_tenant_request", "idx_cash_one_open_per_tenant", "idx_sales_tenant_cash"}.issubset(indexes)
triggers = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")}
assert {"sessions_require_membership_insert", "sales_require_membership_insert", "cash_movements_require_membership_insert", "audit_log_require_membership_insert", "sales_require_open_cash_insert", "cash_movements_require_open_cash_insert"}.issubset(triggers)
tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
assert "bootstrap_state" in tables

db.execute("INSERT INTO bootstrap_state (id) VALUES (1)")
try:
    db.execute("INSERT INTO bootstrap_state (id) VALUES (1)")
    raise AssertionError("Se permitió reclamar dos veces la configuración inicial.")
except sqlite3.IntegrityError:
    pass

sale_columns = {row[1] for row in db.execute("PRAGMA table_info(sales)")}
assert {"voided_by", "voided_at", "void_reason", "notes"}.issubset(sale_columns)
tenant_columns = {row[1] for row in db.execute("PRAGMA table_info(tenants)")}
assert {"legal_name", "cuit", "business_address", "iva_condition", "phone", "contact_email"}.issubset(tenant_columns)

db.execute("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'Comercio de prueba', 'prueba'), ('t2', 'Otro comercio', 'otro')")
db.execute("INSERT INTO users (id, email, full_name, password_hash, password_salt, password_iterations) VALUES ('u1', 'test@example.com', 'Usuario de prueba', 'hash', 'salt', 1000), ('u2', 'other@example.com', 'Otro usuario', 'hash', 'salt', 1000)")
db.execute("INSERT INTO memberships (id, tenant_id, user_id, role) VALUES ('m1', 't1', 'u1', 'owner'), ('m2', 't2', 'u2', 'owner')")
db.execute("INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars) VALUES ('c1', 't1', 'u1', 'day', 1000), ('c2', 't2', 'u2', 'day', 1000)")

try:
    db.execute("INSERT INTO sessions (id, user_id, tenant_id, token_hash, expires_at) VALUES ('bad-session', 'u1', 't2', 'hash', '2099-01-01')")
    raise AssertionError("Se permitió crear una sesión de un usuario en otro comercio.")
except sqlite3.IntegrityError:
    pass

try:
    db.execute("""
        INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars)
        VALUES ('bad-cash', 't2', 'u1', 'night', 1000)
    """)
    raise AssertionError("Se permitió abrir caja con un usuario de otro comercio.")
except sqlite3.IntegrityError:
    pass

try:
    db.execute("""
        INSERT INTO sales (id, tenant_id, cash_session_id, created_by, request_id, subtotal_ars,
                           discount_ars, extra_ars, total_ars, payment_method, received_ars, change_ars)
        VALUES ('bad-sale', 't2', 'c2', 'u1', 'cross-tenant-sale-001', 1000, 0, 0, 1000, 'cash', 1000, 0)
    """)
    raise AssertionError("Se permitió atribuir una venta a un usuario de otro comercio.")
except sqlite3.IntegrityError:
    pass

try:
    db.execute("INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars) VALUES ('c3', 't1', 'u1', 'night', 1000)")
    raise AssertionError("Se permitió abrir dos cajas al mismo tiempo para el mismo comercio.")
except sqlite3.IntegrityError:
    pass

sale = ("s1", "t1", "c1", "u1", "request-unique-001", 1000, 0, 0, 1000, "cash", 1000, 0)
db.execute("""
    INSERT INTO sales (id, tenant_id, cash_session_id, created_by, request_id, subtotal_ars,
                       discount_ars, extra_ars, total_ars, payment_method, received_ars, change_ars)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
""", sale)

try:
    duplicate = ("s2", "t1", "c1", "u1", "request-unique-001", 1000, 0, 0, 1000, "cash", 1000, 0)
    db.execute("""
        INSERT INTO sales (id, tenant_id, cash_session_id, created_by, request_id, subtotal_ars,
                           discount_ars, extra_ars, total_ars, payment_method, received_ars, change_ars)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, duplicate)
    raise AssertionError("Se permitió duplicar una venta con el mismo request_id.")
except sqlite3.IntegrityError:
    pass


db.execute("UPDATE cash_sessions SET status = 'closed' WHERE id = 'c2'")

try:
    db.execute("""
        INSERT INTO sales (id, tenant_id, cash_session_id, created_by, request_id, subtotal_ars,
                           discount_ars, extra_ars, total_ars, payment_method, received_ars, change_ars)
        VALUES ('closed-sale', 't2', 'c2', 'u2', 'closed-cash-sale-001', 1000, 0, 0, 1000, 'cash', 1000, 0)
    """)
    raise AssertionError("Se permitió registrar una venta en una caja cerrada.")
except sqlite3.IntegrityError:
    pass

try:
    db.execute("""
        INSERT INTO cash_movements (id, tenant_id, cash_session_id, created_by, type, amount_ars, reason)
        VALUES ('closed-movement', 't2', 'c2', 'u2', 'withdrawal', 100, 'Prueba')
    """)
    raise AssertionError("Se permitió registrar un retiro en una caja cerrada.")
except sqlite3.IntegrityError:
    pass

print("Migraciones, aislamiento multi-comercio, caja abierta, idempotencia, caja única y anulaciones: OK.")
