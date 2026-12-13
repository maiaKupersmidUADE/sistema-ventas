import pathlib
import sqlite3

root = pathlib.Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")

for migration in sorted((root / "migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))

indexes = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
assert "idx_sales_tenant_request" in indexes
assert "idx_cash_one_open_per_tenant" in indexes
print("Migraciones SQL aplicadas correctamente.")
