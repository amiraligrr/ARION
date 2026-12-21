-- ARION migration 004: dynamic schemas, records, optional field indexes

CREATE TABLE IF NOT EXISTS record_schemas (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    name VARCHAR(64) NOT NULL,
    description VARCHAR(500) NULL,
    fields JSON NOT NULL,
    retention_days INT UNSIGNED NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    enabled TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_record_schemas_app_name (application_id, name),
    KEY idx_record_schemas_app (application_id),
    CONSTRAINT fk_record_schemas_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dynamic_records (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    schema_id INT UNSIGNED NOT NULL,
    schema_name VARCHAR(64) NOT NULL,
    installation_id BIGINT UNSIGNED NULL,
    external_user_id VARCHAR(128) NULL,
    data JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_records_app_schema_created (application_id, schema_id, created_at),
    KEY idx_records_app_schema_updated (application_id, schema_id, updated_at),
    KEY idx_records_installation (installation_id, created_at),
    KEY idx_records_external (application_id, external_user_id, created_at),
    CONSTRAINT fk_records_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_records_schema FOREIGN KEY (schema_id) REFERENCES record_schemas (id) ON DELETE CASCADE,
    CONSTRAINT fk_records_installation FOREIGN KEY (installation_id) REFERENCES installations (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dynamic_record_indexes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    schema_id INT UNSIGNED NOT NULL,
    record_id BIGINT UNSIGNED NOT NULL,
    field_name VARCHAR(64) NOT NULL,
    string_value VARCHAR(255) NULL,
    number_value DECIMAL(30,10) NULL,
    bool_value TINYINT(1) NULL,
    date_value DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_dri_string (application_id, schema_id, field_name, string_value),
    KEY idx_dri_number (application_id, schema_id, field_name, number_value),
    KEY idx_dri_date (application_id, schema_id, field_name, date_value),
    KEY idx_dri_record (record_id),
    CONSTRAINT fk_dri_record FOREIGN KEY (record_id) REFERENCES dynamic_records (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
