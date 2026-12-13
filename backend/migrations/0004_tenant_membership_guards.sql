-- Defense in depth: records must be attributed to a user who belongs to the same tenant.
CREATE TRIGGER sessions_require_membership_insert BEFORE INSERT ON sessions
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id)
BEGIN SELECT RAISE(ABORT, 'session user is not a member of tenant'); END;

CREATE TRIGGER sessions_require_membership_update BEFORE UPDATE OF tenant_id, user_id ON sessions
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id)
BEGIN SELECT RAISE(ABORT, 'session user is not a member of tenant'); END;

CREATE TRIGGER cash_sessions_require_membership_insert BEFORE INSERT ON cash_sessions
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.opened_by)
OR (NEW.closed_by IS NOT NULL AND NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.closed_by))
BEGIN SELECT RAISE(ABORT, 'cash session user is not a member of tenant'); END;

CREATE TRIGGER cash_sessions_require_membership_update BEFORE UPDATE OF tenant_id, opened_by, closed_by ON cash_sessions
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.opened_by)
OR (NEW.closed_by IS NOT NULL AND NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.closed_by))
BEGIN SELECT RAISE(ABORT, 'cash session user is not a member of tenant'); END;

CREATE TRIGGER sales_require_membership_insert BEFORE INSERT ON sales
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.created_by)
BEGIN SELECT RAISE(ABORT, 'sale user is not a member of tenant'); END;

CREATE TRIGGER sales_require_membership_update BEFORE UPDATE OF tenant_id, created_by ON sales
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.created_by)
BEGIN SELECT RAISE(ABORT, 'sale user is not a member of tenant'); END;

CREATE TRIGGER cash_movements_require_membership_insert BEFORE INSERT ON cash_movements
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.created_by)
BEGIN SELECT RAISE(ABORT, 'cash movement user is not a member of tenant'); END;

CREATE TRIGGER cash_movements_require_membership_update BEFORE UPDATE OF tenant_id, created_by ON cash_movements
WHEN NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.created_by)
BEGIN SELECT RAISE(ABORT, 'cash movement user is not a member of tenant'); END;

CREATE TRIGGER audit_log_require_membership_insert BEFORE INSERT ON audit_log
WHEN NEW.user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM memberships WHERE tenant_id = NEW.tenant_id AND user_id = NEW.user_id)
BEGIN SELECT RAISE(ABORT, 'audit user is not a member of tenant'); END;
