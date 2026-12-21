-- ARION migration 003: installations, identities, sessions, events

CREATE TABLE IF NOT EXISTS installations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_uid VARCHAR(80) NOT NULL,
    external_user_id VARCHAR(128) NULL,
    first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    first_app_version VARCHAR(40) NULL,
    app_version VARCHAR(40) NULL,
    sdk_version VARCHAR(32) NULL,
    platform VARCHAR(20) NULL,
    os_version VARCHAR(40) NULL,
    device_model VARCHAR(80) NULL,
    locale VARCHAR(20) NULL,
    session_count INT UNSIGNED NOT NULL DEFAULT 0,
    active_days INT UNSIGNED NOT NULL DEFAULT 0,
    total_events INT UNSIGNED NOT NULL DEFAULT 0,
    last_active_date DATE NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_installations_app_uid (application_id, installation_uid),
    KEY idx_installations_app_last (application_id, last_seen_at),
    KEY idx_installations_app_external (application_id, external_user_id),
    KEY idx_installations_app_first (application_id, first_seen_at),
    CONSTRAINT fk_installations_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS identity_links (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_id BIGINT UNSIGNED NOT NULL,
    external_user_id VARCHAR(128) NOT NULL,
    linked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_identity_installation_user (installation_id, external_user_id),
    KEY idx_identity_app_user (application_id, external_user_id),
    CONSTRAINT fk_identity_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_identity_installation FOREIGN KEY (installation_id) REFERENCES installations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_id BIGINT UNSIGNED NOT NULL,
    session_uid VARCHAR(80) NOT NULL,
    started_at DATETIME NOT NULL,
    ended_at DATETIME NULL,
    duration_seconds INT UNSIGNED NULL,
    events_count INT UNSIGNED NOT NULL DEFAULT 0,
    app_version VARCHAR(40) NULL,
    sdk_version VARCHAR(32) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sessions_app_uid (application_id, session_uid),
    KEY idx_sessions_app_started (application_id, started_at),
    KEY idx_sessions_installation (installation_id, started_at),
    CONSTRAINT fk_sessions_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_sessions_installation FOREIGN KEY (installation_id) REFERENCES installations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_id BIGINT UNSIGNED NULL,
    session_id BIGINT UNSIGNED NULL,
    event_uid VARCHAR(80) NOT NULL,
    name VARCHAR(80) NOT NULL,
    occurred_at DATETIME(3) NOT NULL,
    received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    app_version VARCHAR(40) NULL,
    sdk_version VARCHAR(32) NULL,
    platform VARCHAR(20) NULL,
    properties JSON NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_events_app_uid (application_id, event_uid),
    KEY idx_events_app_time (application_id, occurred_at),
    KEY idx_events_app_name_time (application_id, name, occurred_at),
    KEY idx_events_install_time (installation_id, occurred_at),
    KEY idx_events_session (session_id),
    CONSTRAINT fk_events_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_events_installation FOREIGN KEY (installation_id) REFERENCES installations (id) ON DELETE SET NULL,
    CONSTRAINT fk_events_session FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
