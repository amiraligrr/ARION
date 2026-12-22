<?php

declare(strict_types=1);

namespace Arion\Core;

/**
 * Persistent platform settings with safe defaults.
 */
final class Settings
{
    public const DEFAULTS = [
        'general' => [
            'platform_name' => 'ARION',
            'default_language' => 'en',
            'timezone' => 'UTC',
        ],
        'branding' => [
            'default_variant' => 'full',
            'show_on_about' => true,
            'show_compact_footer' => false,
            'theme' => 'auto',
        ],
        'api' => [
            'default_rate_limit_per_minute' => 120,
            'event_batch_size' => 100,
            'max_payload_kb' => 256,
            'admin_rate_limit_per_minute' => 600,
        ],
        'retention' => [
            'events_days' => 365,
            'records_days' => 730,
            'error_reports_days' => 90,
            'api_logs_days' => 30,
            'audit_logs_days' => 365,
            'ad_stats_days' => 365,
        ],
        'backup' => [
            'enabled' => false,
            'schedule' => 'daily',
            'time' => '02:30',
            'keep' => 14,
        ],
        'security' => [
            'session_lifetime_hours' => 24,
            'login_max_attempts' => 5,
            'login_window_minutes' => 15,
        ],
        'notifications' => [
            'on_new_app' => true,
            'on_sdk_connect' => true,
            'on_key_rotated' => true,
            'on_new_error' => true,
            'on_backup' => true,
            'on_new_user' => true,
            'on_new_ticket' => true,
        ],
        'identity' => [
            'allow_registration' => true,
            'otp_delivery_mode' => 'sms',
            'otp_debug_autofill' => true,
            'otp_ttl_minutes' => 5,
            'otp_resend_seconds' => 60,
            'otp_max_per_hour' => 5,
            'otp_max_attempts' => 5,
            'user_session_hours' => 720,
            'deletion_grace_days' => 14,
            'password_min_length' => 8,
        ],
        'gamification' => [
            'leaderboard_enabled' => true,
            'require_opt_in' => true,
            'snapshot_hour_utc' => 3,
        ],
    ];

    /** @return array<string,mixed> */
    public static function all(): array
    {
        $settings = self::DEFAULTS;
        $rows = Database::fetchAll('SELECT setting_key, value FROM settings');
        foreach ($rows as $row) {
            $decoded = json_decode((string) $row['value'], true);
            if (is_array($decoded) && isset($settings[$row['setting_key']]) && is_array($settings[$row['setting_key']])) {
                $settings[$row['setting_key']] = array_merge($settings[$row['setting_key']], $decoded);
            } else {
                $settings[$row['setting_key']] = $decoded;
            }
        }
        return $settings;
    }

    public static function get(string $path, mixed $default = null): mixed
    {
        $all = self::all();
        $segments = explode('.', $path);
        $value = $all;
        foreach ($segments as $segment) {
            if (!is_array($value) || !array_key_exists($segment, $value)) {
                return $default;
            }
            $value = $value[$segment];
        }
        return $value;
    }

    /** @param array<string,mixed> $group */
    public static function setGroup(string $group, array $groupValues): void
    {
        $current = self::get($group, []);
        if (!is_array($current)) {
            $current = [];
        }
        $merged = array_merge($current, $groupValues);
        Database::execute(
            'INSERT INTO settings (setting_key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = CURRENT_TIMESTAMP',
            [$group, json_encode($merged, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]
        );
    }
}
