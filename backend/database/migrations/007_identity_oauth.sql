-- ARION migration 007: central ARION user accounts, OTP verification, OAuth 2.0 / OIDC, consents, app connections

CREATE TABLE IF NOT EXISTS arion_users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id VARCHAR(32) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    phone_verified_at DATETIME NULL,
    username VARCHAR(32) NOT NULL,
    first_name VARCHAR(80) NOT NULL DEFAULT '',
    last_name VARCHAR(80) NOT NULL DEFAULT '',
    display_name VARCHAR(120) NOT NULL DEFAULT '',
    avatar_path VARCHAR(255) NULL,
    city VARCHAR(100) NULL,
    gender ENUM('male','female','other','unspecified') NOT NULL DEFAULT 'unspecified',
    password_hash VARCHAR(255) NOT NULL,
    status ENUM('active','suspended','deletion_requested','deleted') NOT NULL DEFAULT 'active',
    privacy JSON NULL,
    points_balance INT NOT NULL DEFAULT 0,
    last_login_at DATETIME NULL,
    deletion_requested_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_arion_users_public_id (public_id),
    UNIQUE KEY uq_arion_users_phone (phone),
    UNIQUE KEY uq_arion_users_username (username),
    KEY idx_arion_users_status_created (status, created_at),
    KEY idx_arion_users_last_login (last_login_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS arion_user_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    csrf_token CHAR(64) NOT NULL,
    ip_hash CHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_arion_user_sessions_token (token_hash),
    KEY idx_arion_user_sessions_user (user_id, expires_at),
    CONSTRAINT fk_arion_user_sessions_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS phone_verifications (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    phone VARCHAR(20) NOT NULL,
    purpose ENUM('register','reset') NOT NULL,
    code_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 5,
    consumed_at DATETIME NULL,
    verified_at DATETIME NULL,
    verification_token_hash CHAR(64) NULL,
    token_expires_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip_hash CHAR(64) NULL,
    PRIMARY KEY (id),
    KEY idx_phone_verifications_lookup (phone, purpose, created_at),
    KEY idx_phone_verifications_token (verification_token_hash),
    KEY idx_phone_verifications_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_clients (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    client_id VARCHAR(80) NOT NULL,
    name VARCHAR(120) NOT NULL,
    redirect_uris JSON NOT NULL,
    allowed_scopes JSON NOT NULL,
    status ENUM('active','disabled') NOT NULL DEFAULT 'active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_oauth_clients_application (application_id),
    UNIQUE KEY uq_oauth_clients_client_id (client_id),
    CONSTRAINT fk_oauth_clients_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_signing_keys (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    kid VARCHAR(48) NOT NULL,
    alg VARCHAR(16) NOT NULL DEFAULT 'RS256',
    public_key TEXT NOT NULL,
    private_key_ciphertext MEDIUMTEXT NOT NULL,
    status ENUM('active','retired','revoked') NOT NULL DEFAULT 'active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    rotated_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_oauth_signing_keys_kid (kid),
    KEY idx_oauth_signing_keys_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code_hash CHAR(64) NOT NULL,
    client_db_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    redirect_uri VARCHAR(500) NOT NULL,
    scopes JSON NOT NULL,
    nonce VARCHAR(128) NULL,
    code_challenge VARCHAR(128) NOT NULL,
    code_challenge_method VARCHAR(16) NOT NULL DEFAULT 'S256',
    auth_time DATETIME NULL,
    expires_at DATETIME NOT NULL,
    consumed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ip_hash CHAR(64) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_oauth_codes_hash (code_hash),
    KEY idx_oauth_codes_user (user_id, created_at),
    KEY idx_oauth_codes_expires (expires_at),
    CONSTRAINT fk_oauth_codes_client FOREIGN KEY (client_db_id) REFERENCES oauth_clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_codes_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_codes_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_access_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    token_hash CHAR(64) NOT NULL,
    client_db_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    authorization_code_id BIGINT UNSIGNED NULL,
    scopes JSON NOT NULL,
    issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_oauth_access_hash (token_hash),
    KEY idx_oauth_access_user (user_id, expires_at),
    KEY idx_oauth_access_client_user (client_db_id, user_id, revoked_at),
    KEY idx_oauth_access_expires (expires_at),
    CONSTRAINT fk_oauth_access_client FOREIGN KEY (client_db_id) REFERENCES oauth_clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_access_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_access_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    token_hash CHAR(64) NOT NULL,
    family_id CHAR(36) NOT NULL,
    client_db_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    scopes JSON NOT NULL,
    issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    rotated_at DATETIME NULL,
    revoked_at DATETIME NULL,
    replaced_by_id BIGINT UNSIGNED NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_oauth_refresh_hash (token_hash),
    KEY idx_oauth_refresh_user (user_id, expires_at),
    KEY idx_oauth_refresh_family (family_id),
    KEY idx_oauth_refresh_client_user (client_db_id, user_id),
    KEY idx_oauth_refresh_expires (expires_at),
    CONSTRAINT fk_oauth_refresh_client FOREIGN KEY (client_db_id) REFERENCES oauth_clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_refresh_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_oauth_refresh_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_consents (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    client_db_id INT UNSIGNED NOT NULL,
    scopes JSON NOT NULL,
    granted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    revoked_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_consents_user_app (user_id, application_id),
    KEY idx_user_consents_app (application_id, revoked_at),
    CONSTRAINT fk_user_consents_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_consents_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_consents_client FOREIGN KEY (client_db_id) REFERENCES oauth_clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_app_connections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    client_db_id INT UNSIGNED NOT NULL,
    installation_id BIGINT UNSIGNED NULL,
    scopes JSON NULL,
    first_connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('connected','disconnected') NOT NULL DEFAULT 'connected',
    disconnected_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_app_connections (user_id, application_id),
    KEY idx_user_app_connections_app (application_id, status),
    KEY idx_user_app_connections_install (installation_id),
    CONSTRAINT fk_user_app_connections_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_app_connections_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_app_connections_client FOREIGN KEY (client_db_id) REFERENCES oauth_clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_app_connections_install FOREIGN KEY (installation_id) REFERENCES installations (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE installations
    ADD COLUMN arion_user_id INT UNSIGNED NULL AFTER installation_uid,
    ADD KEY idx_installations_arion_user (application_id, arion_user_id),
    ADD KEY idx_installations_arion_user_last (arion_user_id, last_seen_at),
    ADD CONSTRAINT fk_installations_arion_user FOREIGN KEY (arion_user_id) REFERENCES arion_users (id) ON DELETE SET NULL;

ALTER TABLE audit_logs
    MODIFY COLUMN actor_type ENUM('owner','application','system','user') NOT NULL;

INSERT INTO oauth_clients (application_id, client_id, name, redirect_uris, allowed_scopes, status)
SELECT a.id, CONCAT('arion_app_', a.app_id), a.name,
       JSON_ARRAY(CONCAT('arion-', a.package_name, '://oauth/callback')),
       JSON_ARRAY('openid', 'profile', 'profile:city', 'phone'),
       'active'
FROM applications a
WHERE NOT EXISTS (SELECT 1 FROM oauth_clients c WHERE c.application_id = a.id);
