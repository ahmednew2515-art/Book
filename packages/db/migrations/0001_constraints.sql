CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE booking_blocks ADD CONSTRAINT blocks_one_target CHECK ((staff_id IS NULL) <> (resource_id IS NULL));
--> statement-breakpoint
ALTER TABLE booking_blocks ADD CONSTRAINT blocks_range_shape CHECK (lower_inc(during) AND NOT upper_inc(during) AND NOT isempty(during));
--> statement-breakpoint
ALTER TABLE booking_blocks ADD CONSTRAINT blocks_no_staff_overlap EXCLUDE USING gist (staff_id WITH =, during WITH &&) WHERE (active AND staff_id IS NOT NULL);
--> statement-breakpoint
ALTER TABLE booking_blocks ADD CONSTRAINT blocks_no_resource_overlap EXCLUDE USING gist (resource_id WITH =, during WITH &&) WHERE (active AND resource_id IS NOT NULL);
--> statement-breakpoint
ALTER TABLE bookings ADD CONSTRAINT bookings_status_chk CHECK (status IN ('pending_deposit','confirmed','arrived','completed','no_show','cancelled','expired'));
--> statement-breakpoint
ALTER TABLE deposits ADD CONSTRAINT deposits_status_chk CHECK (status IN ('waiting','received','refund_due','refunded','kept','waived'));
--> statement-breakpoint
ALTER TABLE memberships ADD CONSTRAINT memberships_role_chk CHECK (role IN ('owner','reception','staff') AND (role <> 'staff' OR staff_id IS NOT NULL));
--> statement-breakpoint
ALTER TABLE services ADD CONSTRAINT services_money_chk CHECK (price >= 0 AND deposit >= 0 AND deposit <= price);
--> statement-breakpoint
ALTER TABLE venues ADD CONSTRAINT venues_slot_chk CHECK (slot_minutes BETWEEN 5 AND 120 AND hold_minutes BETWEEN 5 AND 1440);
--> statement-breakpoint
ALTER TABLE venues ADD CONSTRAINT venues_slug_chk CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$' AND slug NOT IN ('api','team','m','invite','og','sw','print','_next','health'));
--> statement-breakpoint
CREATE FUNCTION audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit_log is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_append_only();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_append_only();
