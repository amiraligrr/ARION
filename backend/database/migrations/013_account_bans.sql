-- ARION migration 013: admin bans with reason and optional expiry

ALTER TABLE arion_users
    ADD COLUMN ban_reason VARCHAR(500) NULL AFTER role,
    ADD COLUMN ban_until DATETIME NULL AFTER ban_reason,
    ADD COLUMN banned_at DATETIME NULL AFTER ban_until;
