-- A sale or cash movement must never be attached to a closed cash session.
CREATE TRIGGER sales_require_open_cash_insert
BEFORE INSERT ON sales
WHEN NOT EXISTS (
    SELECT 1 FROM cash_sessions
    WHERE id = NEW.cash_session_id AND tenant_id = NEW.tenant_id AND status = 'open'
)
BEGIN
    SELECT RAISE(ABORT, 'cash session is not open');
END;

CREATE TRIGGER cash_movements_require_open_cash_insert
BEFORE INSERT ON cash_movements
WHEN NOT EXISTS (
    SELECT 1 FROM cash_sessions
    WHERE id = NEW.cash_session_id AND tenant_id = NEW.tenant_id AND status = 'open'
)
BEGIN
    SELECT RAISE(ABORT, 'cash session is not open');
END;
