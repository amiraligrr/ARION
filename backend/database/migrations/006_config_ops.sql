-- ARION migration 006: remote config, SDK connections, errors, logs, jobs, backups

CREATE TABLE IF NOT EXISTS remote_configs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    config_key VARCHAR(80) NOT NULL,
    value JSON NOT NULL,
    value_type ENUM('boolean','integer','number','string','json') NOT NULL,
    description VARCHAR(255) NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_remote_configs_app_key (application_id, config_key),
    CONSTRAINT fk_remote_configs_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS remote_config_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    config_key VARCHAR(80) NOT NULL,
    previous_value JSON NULL,
    new_value JSON NULL,
    previous_type VARCHAR(16) NULL,
    new_type VARCHAR(16) NULL,
    version INT UNSIGNED NOT NULL,
    action ENUM('created','updated','deleted') NOT NULL,
    changed_by INT UNSIGNED NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_config_history_app_key (application_id, config_key, changed_at),
    CONSTRAINT fk_config_history_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sdk_connections (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_uid VARCHAR(80) NOT NULL,
    sdk_version VARCHAR(32) NULL,
    app_version VARCHAR(40) NULL,
    platform VARCHAR(20) NULL,
    os_version VARCHAR(40) NULL,
    device_model VARCHAR(80) NULL,
    locale VARCHAR(20) NULL,
    modules JSON NULL,
    connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_sdk_connections_app_install (application_id, installation_uid),
    KEY idx_sdk_connections_last (application_id, last_seen_at),
    CONSTRAINT fk_sdk_connections_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS error_reports (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    installation_id BIGINT UNSIGNED NULL,
    error_uid VARCHAR(80) NULL,
    message VARCHAR(500) NOT NULL,
    stack_trace TEXT NULL,
    context JSON NULL,
    sdk_version VARCHAR(32) NULL,
    app_version VARCHAR(40) NULL,
    occurred_at DATETIME NOT NULL,
    received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status ENUM('open','resolved','ignored') NOT NULL DEFAULT 'open',
    resolved_at DATETIME NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_error_reports_uid (application_id, error_uid),
    KEY idx_error_reports_app_status (application_id, status, received_at),
    CONSTRAINT fk_error_reports_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    request_id VARCHAR(40) NOT NULL,
    method VARCHAR(10) NOT NULL,
    path VARCHAR(255) NOT NULL,
    status_code SMALLINT UNSIGNED NOT NULL,
    duration_ms DECIMAL(10,2) NOT NULL,
    application_id INT UNSIGNED NULL,
    owner_id INT UNSIGNED NULL,
    ip_hash CHAR(64) NULL,
    user_agent VARCHAR(255) NULL,
    error_code VARCHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_api_logs_time (created_at),
    KEY idx_api_logs_app_time (application_id, created_at),
    KEY idx_api_logs_status_time (status_code, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_type ENUM('owner','application','system') NOT NULL,
    actor_id VARCHAR(64) NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(60) NULL,
    entity_id VARCHAR(64) NULL,
    metadata JSON NULL,
    ip_hash CHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_audit_time (created_at),
    KEY idx_audit_action (action, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS job_runs (
    job_name VARCHAR(60) NOT NULL,
    last_run_at DATETIME NULL,
    last_status ENUM('success','error','running','never') NOT NULL DEFAULT 'never',
    last_message VARCHAR(500) NULL,
    duration_ms INT UNSIGNED NULL,
    next_run_at DATETIME NULL,
    updated_at DATETIME NULL,
    PRIMARY KEY (job_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backups (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    filename VARCHAR(255) NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
    status ENUM('completed','failed','running') NOT NULL DEFAULT 'running',
    trigger_type ENUM('manual','scheduled') NOT NULL DEFAULT 'manual',
    message VARCHAR(500) NULL,
    created_by INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_backups_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
