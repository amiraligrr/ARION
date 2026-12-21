-- ARION migration 008: achievements, points, leaderboard snapshots, central support

CREATE TABLE IF NOT EXISTS achievements (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NULL,
    scope_id INT UNSIGNED NOT NULL DEFAULT 0,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    icon VARCHAR(64) NOT NULL DEFAULT 'trophy',
    points INT NOT NULL DEFAULT 0,
    rule JSON NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_achievements_scope_code (scope_id, code),
    KEY idx_achievements_app_active (application_id, active),
    CONSTRAINT fk_achievements_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS point_rules (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NULL,
    scope_id INT UNSIGNED NOT NULL DEFAULT 0,
    code VARCHAR(64) NOT NULL,
    description VARCHAR(255) NOT NULL DEFAULT '',
    event VARCHAR(80) NOT NULL,
    conditions JSON NULL,
    points INT NOT NULL,
    daily_limit INT UNSIGNED NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_point_rules_scope_code (scope_id, code),
    KEY idx_point_rules_app_active (application_id, active),
    KEY idx_point_rules_event (event, active),
    CONSTRAINT fk_point_rules_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_achievements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    achievement_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NULL,
    unlocked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    progress_current INT UNSIGNED NOT NULL DEFAULT 1,
    progress_target INT UNSIGNED NOT NULL DEFAULT 1,
    metadata JSON NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_achievements (user_id, achievement_id),
    KEY idx_user_achievements_user_time (user_id, unlocked_at),
    CONSTRAINT fk_user_achievements_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_achievements_achievement FOREIGN KEY (achievement_id) REFERENCES achievements (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS points_ledger (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NULL,
    points INT NOT NULL,
    reason VARCHAR(160) NOT NULL,
    source_type ENUM('achievement','rule','adjustment','redemption') NOT NULL DEFAULT 'rule',
    source_id VARCHAR(80) NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_points_ledger_idempotency (idempotency_key),
    KEY idx_points_ledger_user_time (user_id, created_at),
    KEY idx_points_ledger_app_time (application_id, created_at),
    KEY idx_points_ledger_user_app_time (user_id, application_id, created_at),
    CONSTRAINT fk_points_ledger_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_points_ledger_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS leaderboard_snapshots (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    period ENUM('global','weekly','monthly') NOT NULL,
    scope_key VARCHAR(40) NOT NULL DEFAULT 'global',
    payload JSON NOT NULL,
    generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_leaderboard_snapshots (period, scope_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_tickets (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    ticket_no VARCHAR(20) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NULL,
    subject VARCHAR(160) NOT NULL,
    description TEXT NULL,
    priority ENUM('low','normal','high','urgent') NOT NULL DEFAULT 'normal',
    status ENUM('open','answered','pending','resolved','closed') NOT NULL DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    last_response_at DATETIME NULL,
    closed_at DATETIME NULL,
    closed_by ENUM('user','owner') NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_support_tickets_no (ticket_no),
    KEY idx_support_tickets_user (user_id, updated_at),
    KEY idx_support_tickets_status (status, updated_at),
    KEY idx_support_tickets_app (application_id, status),
    CONSTRAINT fk_support_tickets_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_support_tickets_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_messages (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ticket_id INT UNSIGNED NOT NULL,
    sender_type ENUM('user','owner','system') NOT NULL,
    sender_id INT UNSIGNED NULL,
    body TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_support_messages_ticket (ticket_id, created_at),
    CONSTRAINT fk_support_messages_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_attachments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ticket_id INT UNSIGNED NOT NULL,
    message_id BIGINT UNSIGNED NULL,
    uploader_type ENUM('user','owner') NOT NULL DEFAULT 'user',
    original_name VARCHAR(255) NOT NULL,
    path VARCHAR(255) NOT NULL,
    mime VARCHAR(100) NOT NULL,
    size_bytes INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_support_attachments_ticket (ticket_id, message_id),
    KEY idx_support_attachments_message (message_id),
    CONSTRAINT fk_support_attachments_ticket FOREIGN KEY (ticket_id) REFERENCES support_tickets (id) ON DELETE CASCADE,
    CONSTRAINT fk_support_attachments_message FOREIGN KEY (message_id) REFERENCES support_messages (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO remote_configs (application_id, config_key, value, value_type, description, version)
SELECT a.id, 'identity_login_enabled', 'true', 'boolean', 'Show the Login with ARION option in the connected app.', 1
FROM applications a
WHERE NOT EXISTS (SELECT 1 FROM remote_configs r WHERE r.application_id = a.id AND r.config_key = 'identity_login_enabled');
