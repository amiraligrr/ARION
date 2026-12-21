-- ARION migration 005: internal ads network, campaigns, impressions, clicks

CREATE TABLE IF NOT EXISTS campaigns (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(120) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NULL,
    image_path VARCHAR(255) NULL,
    destination_type ENUM('app','url') NOT NULL DEFAULT 'app',
    destination_app_id INT UNSIGNED NULL,
    destination_url VARCHAR(500) NULL,
    starts_at DATETIME NULL,
    ends_at DATETIME NULL,
    priority INT NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    impression_limit INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_campaigns_active (active, starts_at, ends_at),
    CONSTRAINT fk_campaigns_destination FOREIGN KEY (destination_app_id) REFERENCES applications (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS campaign_sources (
    campaign_id INT UNSIGNED NOT NULL,
    application_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (campaign_id, application_id),
    KEY idx_campaign_sources_app (application_id),
    CONSTRAINT fk_campaign_sources_campaign FOREIGN KEY (campaign_id) REFERENCES campaigns (id) ON DELETE CASCADE,
    CONSTRAINT fk_campaign_sources_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS campaign_placements (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    campaign_id INT UNSIGNED NOT NULL,
    placement_key VARCHAR(64) NOT NULL,
    daily_cap_per_user INT UNSIGNED NULL,
    session_cap_per_user INT UNSIGNED NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_campaign_placement (campaign_id, placement_key),
    CONSTRAINT fk_campaign_placements_campaign FOREIGN KEY (campaign_id) REFERENCES campaigns (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ad_impressions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    campaign_id INT UNSIGNED NOT NULL,
    placement_key VARCHAR(64) NOT NULL,
    installation_uid VARCHAR(80) NULL,
    session_uid VARCHAR(80) NULL,
    impression_uid VARCHAR(80) NOT NULL,
    shown_at DATETIME(3) NOT NULL,
    clicked_at DATETIME(3) NULL,
    click_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ad_impressions_uid (application_id, impression_uid),
    KEY idx_ad_impressions_campaign_time (campaign_id, shown_at),
    KEY idx_ad_impressions_app_time (application_id, shown_at),
    KEY idx_ad_impressions_cap (campaign_id, placement_key, installation_uid, shown_at),
    CONSTRAINT fk_ad_impressions_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_ad_impressions_campaign FOREIGN KEY (campaign_id) REFERENCES campaigns (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ad_clicks (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    application_id INT UNSIGNED NOT NULL,
    campaign_id INT UNSIGNED NOT NULL,
    placement_key VARCHAR(64) NOT NULL,
    impression_id BIGINT UNSIGNED NULL,
    click_uid VARCHAR(80) NOT NULL,
    installation_uid VARCHAR(80) NULL,
    clicked_at DATETIME(3) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_ad_clicks_uid (application_id, click_uid),
    KEY idx_ad_clicks_campaign_time (campaign_id, clicked_at),
    KEY idx_ad_clicks_impression (impression_id),
    CONSTRAINT fk_ad_clicks_app FOREIGN KEY (application_id) REFERENCES applications (id) ON DELETE CASCADE,
    CONSTRAINT fk_ad_clicks_campaign FOREIGN KEY (campaign_id) REFERENCES campaigns (id) ON DELETE CASCADE,
    CONSTRAINT fk_ad_clicks_impression FOREIGN KEY (impression_id) REFERENCES ad_impressions (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
