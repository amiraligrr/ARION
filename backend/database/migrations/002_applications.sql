-- ARION migration 002: applications, modules, credentials

CREATE TABLE IF NOT EXISTS applications (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    app_id VARCHAR(32) NOT NULL,
    name VARCHAR(120) NOT NULL,
    package_name VARCHAR(190) NOT NULL,
    description TEXT NULL,
    category VARCHAR(60) NOT NULL DEFAULT 'other',
    icon_path VARCHAR(255) NULL,
    current_version VARCHAR(40) NOT NULL DEFAULT '1.0.0',
    myket_url VARCHAR(500) NULL,
    bazaar_url VARCHAR(500) NULL,
    website_url VARCHAR(500) NULL,
    status ENUM('active','disabled') NOT NULL DEFAULT 'active',
    client_key_hash CHAR(64) NOT NULL,
    client_key_ciphertext TEXT NOT NULL,
    client_key_prefix VARCHAR(24) NOT NULL,
    client_key_rotated_at DATETIME NULL,
    sdk_version VARCHAR(32) NULL,
    first_connected_at DATETIME NULL,
    last_connected_at DATETIME NULL,
    config_version INT UNSIGNED NOT NULL DEFAULT 1,
    catalog_listed TINYINT(1) NOT NULL DEFAULT 1,
    release_status ENUM('released','beta','coming_soon','hidden') NOT NULL DEFAULT 'released',
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_applications_app_id (app_id),
    UNIQUE KEY uq_applications_package (package_name),
    UNIQUE KEY uq_applications_key_hash (client_key_hash),
    KEY idx_applications_status (status),
    KEY idx_applications_catalog (catalog_listed, sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS application_modules (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    module_key VARCHAR(40) NOT NULL,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    settings JSON NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_app_modules (application_id, module_key),
    CONSTRAINT fk_app_modules_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS application_versions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    version VARCHAR(40) NOT NULL,
    sdk_version VARCHAR(32) NULL,
    platform VARCHAR(20) NOT NULL DEFAULT 'android',
    first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    installations_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_app_versions (application_id, version),
    KEY idx_app_versions_app (application_id, last_seen_at),
    CONSTRAINT fk_app_versions_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
