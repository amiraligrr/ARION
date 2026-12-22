-- ARION migration 011: only female/male genders; gender is required on accounts

-- Normalize any legacy placeholder values before narrowing the enum.
UPDATE arion_users SET gender = 'male' WHERE gender NOT IN ('male', 'female');

ALTER TABLE arion_users
    MODIFY COLUMN gender ENUM('male', 'female') NOT NULL;
