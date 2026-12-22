-- ARION migration 009: on-screen OTP delivery mode support (admin-controlled temporary mode)

ALTER TABLE phone_verifications
    ADD COLUMN onscreen_code VARCHAR(6) NULL AFTER code_hash;
