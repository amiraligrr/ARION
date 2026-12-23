-- ARION migration 012: distinguish standard end-user accounts from ARION administrators

ALTER TABLE arion_users
    ADD COLUMN role ENUM('user', 'admin') NOT NULL DEFAULT 'user' AFTER status;
