<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Settings;
use Arion\Core\Validator;

final class RemoteConfigService
{
    public const TYPES = ['boolean', 'integer', 'number', 'string', 'json'];

    /** @return array<string,array{value:mixed,type:string,description:string}> */
    public static function defaults(): array
    {
        $branding = [
            'variant' => (string) Settings::get('branding.default_variant', 'full'),
            'show_on_about' => (bool) Settings::get('branding.show_on_about', true),
            'show_compact_footer' => (bool) Settings::get('branding.show_compact_footer', false),
            'theme' => (string) Settings::get('branding.theme', 'auto'),
        ];
        return [
            'maintenance_mode' => ['value' => false, 'type' => 'boolean', 'description' => 'When true the app should show its maintenance screen.'],
            'maintenance_message' => ['value' => "We'll be back shortly.", 'type' => 'string', 'description' => 'Message shown while maintenance mode is active.'],
            'branding' => ['value' => $branding, 'type' => 'json', 'description' => 'ARION branding presentation: variant, theme, about screen and footer visibility.'],
            'feature_flags' => ['value' => [], 'type' => 'json', 'description' => 'Key/value feature flags. Read nested values with ARION.config.getBool("feature_flags.<name>").'],
            'ads_enabled' => ['value' => true, 'type' => 'boolean', 'description' => 'Master switch for ARION internal ads.'],
            'our_apps_enabled' => ['value' => true, 'type' => 'boolean', 'description' => 'Allow the app to show the Our Apps catalog.'],
            'ad_placements' => [
                'value' => [
                    'home_banner' => 'tapsell',
                    'home_native' => 'arion',
                    'rewarded' => 'tapsell',
                    'interstitial' => 'tapsell',
                ],
                'type' => 'json',
                'description' => 'Placement routing between Tapsell (independent SDK) and ARION internal ads. Never simulate Tapsell rewards.',
            ],
            'min_sdk_version' => ['value' => '1.0.0', 'type' => 'string', 'description' => 'Minimum supported ARION Android SDK version.'],
            'refresh_interval_seconds' => ['value' => 900, 'type' => 'integer', 'description' => 'How often the SDK refreshes remote config in the background.'],
            'error_reporting_enabled' => ['value' => true, 'type' => 'boolean', 'description' => 'Allow the SDK to report handled exceptions.'],
            'identity_login_enabled' => ['value' => true, 'type' => 'boolean', 'description' => 'Show the Login with ARION option in the connected application.'],
        ];
    }

    public static function isValidKey(string $key): bool
    {
        return (bool) preg_match('/^[a-z][a-z0-9_]{1,79}$/', $key);
    }

    public static function normalizeValue(string $type, mixed $value): mixed
    {
        if (!in_array($type, self::TYPES, true)) {
            throw ApiException::validation(['type' => ['Type must be one of: ' . implode(', ', self::TYPES) . '.']]);
        }
        $field = 'value';
        switch ($type) {
            case 'boolean':
                if (!is_bool($value)) {
                    throw ApiException::validation([$field => ['Value must be a boolean for type "boolean".']]);
                }
                return $value;
            case 'integer':
                if (is_bool($value) || !is_int($value)) {
                    throw ApiException::validation([$field => ['Value must be an integer for type "integer".']]);
                }
                return $value;
            case 'number':
                if (is_bool($value) || (!is_int($value) && !is_float($value))) {
                    throw ApiException::validation([$field => ['Value must be a number for type "number".']]);
                }
                return $value + 0;
            case 'string':
                if (!is_string($value)) {
                    throw ApiException::validation([$field => ['Value must be a string for type "string".']]);
                }
                return $value;
            case 'json':
                if ($value === null) {
                    throw ApiException::validation([$field => ['Value must be valid JSON (not null).']]);
                }
                return $value;
        }
        return $value;
    }

    public static function inferType(mixed $value): string
    {
        if (is_bool($value)) {
            return 'boolean';
        }
        if (is_int($value)) {
            return 'integer';
        }
        if (is_float($value)) {
            return 'number';
        }
        if (is_string($value)) {
            return 'string';
        }
        return 'json';
    }

    public static function validateKnownKey(string $key, mixed $value): void
    {
        switch ($key) {
            case 'maintenance_mode':
            case 'ads_enabled':
            case 'our_apps_enabled':
            case 'error_reporting_enabled':
            case 'identity_login_enabled':
                if (!is_bool($value)) {
                    throw ApiException::validation(['value' => ["{$key} must be a boolean."]]);
                }
                break;
            case 'maintenance_message':
                if (!is_string($value) || mb_strlen($value) > 500) {
                    throw ApiException::validation(['value' => ['maintenance_message must be a string of at most 500 characters.']]);
                }
                break;
            case 'refresh_interval_seconds':
                if (!is_int($value) || $value < 30 || $value > 86400) {
                    throw ApiException::validation(['value' => ['refresh_interval_seconds must be an integer between 30 and 86400.']]);
                }
                break;
            case 'min_sdk_version':
                if (!is_string($value) || !preg_match('/^\d+\.\d+\.\d+$/', $value)) {
                    throw ApiException::validation(['value' => ['min_sdk_version must be a semantic version such as 1.0.0.']]);
                }
                break;
            case 'branding':
                if (!is_array($value) || array_is_list($value)) {
                    throw ApiException::validation(['value' => ['branding must be a JSON object.']]);
                }
                $errors = [];
                foreach ($value as $k => $v) {
                    if (!in_array($k, ['variant', 'show_on_about', 'show_compact_footer', 'theme'], true)) {
                        $errors[] = "Unknown branding option: {$k}.";
                    }
                }
                if (isset($value['variant']) && !in_array($value['variant'], ['full', 'compact', 'logo', 'none'], true)) {
                    $errors[] = 'branding.variant must be one of: full, compact, logo, none.';
                }
                if (isset($value['theme']) && !in_array($value['theme'], ['auto', 'dark', 'light'], true)) {
                    $errors[] = 'branding.theme must be one of: auto, dark, light.';
                }
                foreach (['show_on_about', 'show_compact_footer'] as $boolKey) {
                    if (isset($value[$boolKey]) && !is_bool($value[$boolKey])) {
                        $errors[] = "branding.{$boolKey} must be a boolean.";
                    }
                }
                if ($errors !== []) {
                    throw ApiException::validation(['value' => $errors]);
                }
                break;
            case 'ad_placements':
                if (!is_array($value) || ($value !== [] && array_is_list($value))) {
                    throw ApiException::validation(['value' => ['ad_placements must be a JSON object mapping placement keys to providers.']]);
                }
                $errors = [];
                foreach ($value as $placement => $provider) {
                    if (!is_string($placement) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $placement)) {
                        $errors[] = "Invalid placement key: {$placement}.";
                    }
                    if (!in_array($provider, ['arion', 'tapsell', 'none'], true)) {
                        $errors[] = "Placement {$placement}: provider must be arion, tapsell or none.";
                    }
                }
                if ($errors !== []) {
                    throw ApiException::validation(['value' => $errors]);
                }
                break;
            case 'feature_flags':
                if (!is_array($value) || ($value !== [] && array_is_list($value))) {
                    throw ApiException::validation(['value' => ['feature_flags must be a JSON object.']]);
                }
                break;
        }
    }

    public static function seedDefaults(int $appDbId): void
    {
        foreach (self::defaults() as $key => $def) {
            Database::execute(
                'INSERT INTO remote_configs (application_id, config_key, value, value_type, description, version)
                 VALUES (?, ?, ?, ?, ?, 1)
                 ON DUPLICATE KEY UPDATE config_key = config_key',
                [$appDbId, $key, json_encode($def['value'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $def['type'], $def['description']]
            );
        }
    }

    /** @return array{version:int,updated_at:?string,items:array<int,array>} */
    public static function listForApp(int $appDbId): array
    {
        $app = Database::fetch('SELECT config_version, updated_at FROM applications WHERE id = ?', [$appDbId]);
        $rows = Database::fetchAll(
            'SELECT config_key, value, value_type, description, version, updated_at
             FROM remote_configs WHERE application_id = ? ORDER BY config_key',
            [$appDbId]
        );
        $defaults = self::defaults();
        $items = [];
        foreach ($rows as $r) {
            $items[] = [
                'key' => $r['config_key'],
                'value' => json_decode((string) $r['value'], true),
                'type' => $r['value_type'],
                'description' => $r['description'],
                'version' => (int) $r['version'],
                'updated_at' => $r['updated_at'],
                'is_default_key' => array_key_exists($r['config_key'], $defaults),
            ];
        }
        return [
            'version' => (int) ($app['config_version'] ?? 1),
            'items' => $items,
        ];
    }

    public static function getRow(int $appDbId, string $key): ?array
    {
        $row = Database::fetch(
            'SELECT * FROM remote_configs WHERE application_id = ? AND config_key = ?',
            [$appDbId, $key]
        );
        if (!$row) {
            return null;
        }
        $row['value'] = json_decode((string) $row['value'], true);
        return $row;
    }

    public static function set(
        int $appDbId,
        string $key,
        mixed $value,
        ?string $type = null,
        ?string $description = null,
        ?int $ownerId = null,
        ?string $note = null,
        ?string $ipHash = null,
    ): array {
        if (!self::isValidKey($key)) {
            throw ApiException::validation(['key' => ['Key must be lowercase letters, numbers and underscores and start with a letter.']]);
        }
        $defaults = self::defaults();
        if (array_key_exists($key, $defaults)) {
            $type = $defaults[$key]['type'];
            if ($description === null) {
                $description = $defaults[$key]['description'];
            }
        } elseif ($type === null) {
            $type = self::inferType($value);
        }
        $value = self::normalizeValue($type, $value);
        self::validateKnownKey($key, $value);
        if ($description !== null && mb_strlen($description) > 255) {
            throw ApiException::validation(['description' => ['Description must be at most 255 characters.']]);
        }
        if ($note !== null && mb_strlen($note) > 255) {
            $note = mb_substr($note, 0, 255);
        }

        $result = Database::transaction(function () use ($appDbId, $key, $value, $type, $description, $ownerId, $note, $ipHash): array {
            $existing = Database::fetch(
                'SELECT * FROM remote_configs WHERE application_id = ? AND config_key = ? FOR UPDATE',
                [$appDbId, $key]
            );
            $json = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($existing) {
                $version = (int) $existing['version'] + 1;
                Database::execute(
                    'UPDATE remote_configs SET value = ?, value_type = ?, description = ?, version = ?, updated_at = UTC_TIMESTAMP()
                     WHERE id = ?',
                    [$json, $type, $description ?? $existing['description'], $version, $existing['id']]
                );
                $action = 'updated';
                $previous = json_decode((string) $existing['value'], true);
                $previousType = $existing['value_type'];
            } else {
                $version = 1;
                Database::execute(
                    'INSERT INTO remote_configs (application_id, config_key, value, value_type, description, version, updated_at)
                     VALUES (?, ?, ?, ?, ?, 1, UTC_TIMESTAMP())',
                    [$appDbId, $key, $json, $type, $description]
                );
                $action = 'created';
                $previous = null;
                $previousType = null;
            }
            Database::execute(
                'INSERT INTO remote_config_history (application_id, config_key, previous_value, new_value, previous_type, new_type, version, action, changed_by, changed_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [
                    $appDbId,
                    $key,
                    $previous === null ? null : json_encode($previous, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    $json,
                    $previousType,
                    $type,
                    $version,
                    $action,
                    $ownerId,
                ]
            );
            Database::execute('UPDATE applications SET config_version = config_version + 1, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$appDbId]);
            $newVersion = (int) Database::value('SELECT config_version FROM applications WHERE id = ?', [$appDbId]);
            AuditService::owner((int) $ownerId, 'config.' . $action, 'remote_config', $key, ['application_id' => $appDbId, 'version' => $version, 'note' => $note], $ipHash);
            return ['key' => $key, 'value' => $value, 'type' => $type, 'version' => $version, 'config_version' => $newVersion, 'action' => $action];
        });
        return $result;
    }

    public static function delete(int $appDbId, string $key, int $ownerId, ?string $ipHash = null): void
    {
        $existing = Database::fetch(
            'SELECT * FROM remote_configs WHERE application_id = ? AND config_key = ?',
            [$appDbId, $key]
        );
        if (!$existing) {
            throw ApiException::notFound('Configuration key not found.');
        }
        Database::transaction(function () use ($appDbId, $key, $existing, $ownerId, $ipHash): void {
            Database::execute('DELETE FROM remote_configs WHERE id = ?', [$existing['id']]);
            Database::execute(
                'INSERT INTO remote_config_history (application_id, config_key, previous_value, new_value, previous_type, new_type, version, action, changed_by, changed_at)
                 VALUES (?, ?, ?, NULL, ?, NULL, ?, "deleted", ?, UTC_TIMESTAMP())',
                [$appDbId, $key, $existing['value'], $existing['value_type'], (int) $existing['version'] + 1, $ownerId]
            );
            Database::execute('UPDATE applications SET config_version = config_version + 1, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$appDbId]);
            AuditService::owner($ownerId, 'config.deleted', 'remote_config', $key, ['application_id' => $appDbId], $ipHash);
        });
    }

    public static function history(int $appDbId, ?string $key = null, int $limit = 100): array
    {
        $limit = max(1, min(300, $limit));
        $params = [$appDbId];
        $sql = 'SELECT h.id, h.config_key, h.previous_value, h.new_value, h.previous_type, h.new_type, h.version, h.action, h.changed_at,
                       o.name AS changed_by_name
                FROM remote_config_history h
                LEFT JOIN owners o ON o.id = h.changed_by
                WHERE h.application_id = ?';
        if ($key !== null && $key !== '') {
            $sql .= ' AND h.config_key = ?';
            $params[] = $key;
        }
        $sql .= ' ORDER BY h.changed_at DESC, h.id DESC LIMIT ' . $limit;
        $rows = Database::fetchAll($sql, $params);
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'key' => $r['config_key'],
            'previous_value' => $r['previous_value'] !== null ? json_decode((string) $r['previous_value'], true) : null,
            'new_value' => $r['new_value'] !== null ? json_decode((string) $r['new_value'], true) : null,
            'previous_type' => $r['previous_type'],
            'new_type' => $r['new_type'],
            'version' => (int) $r['version'],
            'action' => $r['action'],
            'changed_by' => $r['changed_by_name'] ?? 'System',
            'changed_at' => $r['changed_at'],
        ], $rows);
    }

    /** @return array{version:int,updated_at:?string,config:object} */
    public static function clientPayload(int $appDbId): array
    {
        $app = Database::fetch('SELECT config_version FROM applications WHERE id = ?', [$appDbId]);
        $rows = Database::fetchAll(
            'SELECT config_key, value, updated_at FROM remote_configs WHERE application_id = ? ORDER BY config_key',
            [$appDbId]
        );
        $config = [];
        $latest = null;
        foreach ($rows as $r) {
            $config[$r['config_key']] = json_decode((string) $r['value'], true);
            if ($latest === null || strcmp((string) $r['updated_at'], $latest) > 0) {
                $latest = $r['updated_at'];
            }
        }
        return [
            'version' => (int) ($app['config_version'] ?? 1),
            'updated_at' => $latest,
            'config' => (object) $config,
        ];
    }
}
