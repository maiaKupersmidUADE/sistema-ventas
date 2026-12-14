-- Business identity used by internal order slips (not a fiscal invoice).
ALTER TABLE tenants ADD COLUMN legal_name TEXT;
ALTER TABLE tenants ADD COLUMN cuit TEXT;
ALTER TABLE tenants ADD COLUMN business_address TEXT;
ALTER TABLE tenants ADD COLUMN iva_condition TEXT;
ALTER TABLE tenants ADD COLUMN phone TEXT;
ALTER TABLE tenants ADD COLUMN contact_email TEXT;

-- Optional note printed on the internal order slip.
ALTER TABLE sales ADD COLUMN notes TEXT;
