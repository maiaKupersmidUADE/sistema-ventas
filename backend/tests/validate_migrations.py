import pathlib
import sqlite3

root = pathlib.Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")

for migration in sorted((root / "migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))

indexes = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
assert "idx_sales_tenant_request" in indexes
assert "idx_cash_one_open_per_tenant" in indexes
assert "idx_sales_tenant_cash" in indexes
sale_columns = {row[1] for row in db.execute("PRAGMA table_info(sales)")}
assert {"voided_by", "voided_at", "void_reason"}.issubset(sale_columns)

db.execute("INSERT INTO tenants (id, name, slug) VALUES ('t1', 'Comercio de prueba', 'prueba')")
db.execute("INSERT INTO users (id, email, full_name, password_hash, password_salt, password_iterations) VALUES ('u1', 'test@example.com', 'Usuario de prueba', 'hash', 'salt', 1000)")
db.execute("INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars) VALUES ('c1', 't1', 'u1', 'day', 1000)")

try:
    db.execute("INSERT INTO cash_sessions (id, tenant_id, opened_by, shift, opening_amount_ars) VALUES ('c2', 't1', 'u1', 'night', 1000)")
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

print("Migraciones, idempotencia, caja única y anulación auditada: OK.")
