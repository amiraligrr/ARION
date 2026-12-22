-- ARION migration 009: app-scoped user cloud synchronization and achievement showcase

CREATE TABLE IF NOT EXISTS cloud_sync_users (
    application_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (application_id, user_id),
    CONSTRAINT fk_cloud_sync_users_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_cloud_sync_users_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cloud_sync_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    collection VARCHAR(64) NOT NULL,
    item_id VARCHAR(128) NOT NULL,
    data MEDIUMTEXT NULL,
    deleted TINYINT(1) NOT NULL DEFAULT 0,
    client_updated_at BIGINT UNSIGNED NOT NULL,
    revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_cloud_sync_item (application_id, user_id, collection, item_id),
    KEY idx_cloud_sync_revision (application_id, user_id, revision),
    CONSTRAINT fk_cloud_sync_items_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_cloud_sync_items_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_featured_achievements (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    achievement_id INT UNSIGNED NOT NULL,
    position TINYINT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_featured_achievement (user_id, achievement_id),
    KEY idx_user_featured_user_pos (user_id, position),
    CONSTRAINT fk_user_featured_user FOREIGN KEY (user_id) REFERENCES arion_users (id) ON DELETE CASCADE,
    CONSTRAINT fk_user_featured_achievement FOREIGN KEY (achievement_id) REFERENCES achievements (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO application_modules (application_id, module_key, enabled, updated_at)
SELECT a.id, 'cloud_sync', 1, UTC_TIMESTAMP() FROM applications a
WHERE NOT EXISTS (
    SELECT 1 FROM application_modules m WHERE m.application_id = a.id AND m.module_key = 'cloud_sync'
);
