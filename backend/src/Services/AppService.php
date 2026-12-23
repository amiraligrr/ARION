<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Crypto;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Validator;

final class AppService
{
    public const MODULES = [
        'analytics' => ['label' => 'Analytics & Events', 'description' => 'Session tracking, event collection, installations and analytics.'],
        'records' => ['label' => 'Dynamic Records', 'description' => 'Schema-validated custom record storage.'],
        'our_apps' => ['label' => 'Our Apps', 'description' => 'Official catalog of applications covered by ARION.'],
        'ads' => ['label' => 'Internal Ads', 'description' => 'Private cross-promotion campaigns (independent from Tapsell).'],
        'remote_config' => ['label' => 'Remote Config', 'description' => 'Feature flags, settings and maintenance mode without new APKs.'],
        'branding' => ['label' => 'ARION Branding', 'description' => 'Official "Powered by ARION" branding components.'],
        'error_reports' => ['label' => 'Error Reports', 'description' => 'Crash and handled-exception reporting from the SDK.'],
        'cloud_sync' => ['label' => 'Cloud Sync', 'description' => 'Local-first per-user application data synchronization for signed-in ARION users.'],
    ];

    public const CATEGORIES = ['game', 'utility', 'productivity', 'lifestyle', 'education', 'finance', 'health', 'social', 'entertainment', 'other'];

    public static function uploadDir(): string
    {
        return rtrim((string) Env::get('ARION_UPLOAD_PATH', dirname(__DIR__, 2) . '/public/uploads'), '/');
    }

    public static function publicBaseUrl(): string
    {
        return rtrim((string) Env::get('ARION_PUBLIC_URL', ''), '/');
    }

    public static function apiBaseUrl(): string
    {
        return rtrim((string) Env::get('ARION_API_BASE_URL', 'http://localhost:4310/api/v1'), '/');
    }

    public static function currentSdkVersion(): string
    {
        return (string) Env::get('ARION_SDK_VERSION', '1.0.0');
    }

    public static function iconUrl(array $app): string
    {
        if (!empty($app['icon_path'])) {
            return '/uploads/' . ltrim((string) $app['icon_path'], '/');
        }
        return '/api/v1/apps/' . rawurlencode((string) $app['app_id']) . '/icon';
    }

    public static function connectionStatus(?string $lastConnectedAt, ?string $firstConnectedAt): string
    {
        if ($firstConnectedAt === null && $lastConnectedAt === null) {
            return 'never';
        }
        if ($lastConnectedAt === null) {
            return 'disconnected';
        }
        $ts = strtotime($lastConnectedAt . ' UTC');
        if ($ts !== false && $ts >= time() - 86400) {
            return 'connected';
        }
        if ($ts !== false && $ts >= time() - 14 * 86400) {
            return 'idle';
        }
        return 'disconnected';
    }

    public static function serialize(array $app, array $extra = []): array
    {
        $data = [
            'id' => (int) $app['id'],
            'app_id' => $app['app_id'],
            'name' => $app['name'],
            'package_name' => $app['package_name'],
            'description' => $app['description'],
            'category' => $app['category'],
            'icon_url' => self::iconUrl($app),
            'current_version' => $app['current_version'],
            'myket_url' => $app['myket_url'],
            'bazaar_url' => $app['bazaar_url'],
            'website_url' => $app['website_url'],
            'status' => $app['status'],
            'client_key_prefix' => $app['client_key_prefix'],
            'client_key_rotated_at' => $app['client_key_rotated_at'] ?? null,
            'sdk_version' => $app['sdk_version'],
            'first_connected_at' => $app['first_connected_at'],
            'last_connected_at' => $app['last_connected_at'],
            'connection_status' => self::connectionStatus($app['last_connected_at'], $app['first_connected_at']),
            'config_version' => (int) $app['config_version'],
            'catalog_listed' => (bool) $app['catalog_listed'],
            'release_status' => $app['release_status'],
            'sort_order' => (int) $app['sort_order'],
            'created_at' => $app['created_at'],
            'updated_at' => $app['updated_at'],
        ];
        return array_merge($data, $extra);
    }

    public static function findRaw(string $identifier): ?array
    {
        if (ctype_digit($identifier)) {
            return Database::fetch('SELECT * FROM applications WHERE id = ?', [(int) $identifier]);
        }
        return Database::fetch('SELECT * FROM applications WHERE app_id = ?', [$identifier]);
    }

    public static function requireRaw(string $identifier): array
    {
        $app = self::findRaw($identifier);
        if (!$app) {
            throw ApiException::notFound('Application not found.', 'app_not_found');
        }
        return $app;
    }

    public static function requireRawById(int $id): array
    {
        $app = Database::fetch('SELECT * FROM applications WHERE id = ?', [$id]);
        if (!$app) {
            throw ApiException::notFound('Application not found.', 'app_not_found');
        }
        return $app;
    }

    public static function findByClientKey(string $key): ?array
    {
        if ($key === '' || !str_starts_with($key, 'arion_pk_')) {
            return null;
        }
        $app = Database::fetch('SELECT * FROM applications WHERE client_key_hash = ?', [Crypto::hashKey($key)]);
        return $app ?: null;
    }

    public static function modulesForApp(int $appDbId): array
    {
        $rows = Database::fetchAll(
            'SELECT module_key, enabled, settings, updated_at FROM application_modules WHERE application_id = ?',
            [$appDbId]
        );
        $byKey = [];
        foreach ($rows as $row) {
            $byKey[$row['module_key']] = $row;
        }
        $result = [];
        foreach (self::MODULES as $key => $meta) {
            $row = $byKey[$key] ?? null;
            $result[] = [
                'key' => $key,
                'label' => $meta['label'],
                'description' => $meta['description'],
                'enabled' => $row ? (bool) $row['enabled'] : true,
                'settings' => $row && $row['settings'] !== null ? json_decode((string) $row['settings'], true) : null,
                'updated_at' => $row['updated_at'] ?? null,
            ];
        }
        return $result;
    }

    /** @return array<string,bool> */
    public static function moduleFlags(int $appDbId): array
    {
        $flags = [];
        foreach (self::modulesForApp($appDbId) as $module) {
            $flags[$module['key']] = $module['enabled'];
        }
        return $flags;
    }

    public static function isModuleEnabled(int $appDbId, string $moduleKey): bool
    {
        $row = Database::fetch(
            'SELECT enabled FROM application_modules WHERE application_id = ? AND module_key = ?',
            [$appDbId, $moduleKey]
        );
        return $row === null ? true : (bool) $row['enabled'];
    }

    public static function requireModule(array $app, string $moduleKey): void
    {
        if (!self::isModuleEnabled((int) $app['id'], $moduleKey)) {
            throw new ApiException(403, 'module_disabled', "The {$moduleKey} module is disabled for this application.");
        }
    }

    public static function generateUniqueAppId(): string
    {
        for ($i = 0; $i < 10; $i++) {
            $id = Crypto::generateAppId();
            if (!Database::fetch('SELECT id FROM applications WHERE app_id = ?', [$id])) {
                return $id;
            }
        }
        throw new \RuntimeException('Unable to generate a unique application id.');
    }

    /**
     * Register a new application and provision its credentials, modules and default remote config.
     * $data must already be validated by the controller.
     */
    public static function register(array $data, int $ownerId, ?string $ipHash = null): array
    {
        $iconData = $data['icon'] ?? null;
        $requestedModules = $data['modules'] ?? [];
        unset($data['icon'], $data['modules']);

        $packageName = strtolower($data['package_name']);
        if (Database::fetch('SELECT id FROM applications WHERE package_name = ?', [$packageName])) {
            throw ApiException::validation(['package_name' => ['This package name is already registered in ARION.']]);
        }
        $appId = self::generateUniqueAppId();
        $clientKey = Crypto::generateClientKey();
        $iconPath = null;
        if (is_string($iconData) && $iconData !== '') {
            $iconPath = self::saveImageFromDataUrl($iconData, 'icons', $appId);
        }

        $fields = [
            'app_id' => $appId,
            'name' => $data['name'],
            'package_name' => strtolower($data['package_name']),
            'description' => $data['description'] ?? '',
            'category' => $data['category'] ?? 'other',
            'icon_path' => $iconPath,
            'current_version' => $data['current_version'] ?? '1.0.0',
            'myket_url' => $data['myket_url'] ?? null,
            'bazaar_url' => $data['bazaar_url'] ?? null,
            'website_url' => $data['website_url'] ?? null,
            'client_key_hash' => Crypto::hashKey($clientKey),
            'client_key_ciphertext' => Crypto::encrypt($clientKey),
            'client_key_prefix' => substr($clientKey, 0, 22),
        ];

        $appDbId = Database::transaction(function () use ($fields, $requestedModules, $ownerId, $clientKey, $ipHash, $appId): int {
            $id = Database::insert(
                'INSERT INTO applications (app_id, name, package_name, description, category, icon_path, current_version,
                    myket_url, bazaar_url, website_url, client_key_hash, client_key_ciphertext, client_key_prefix, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                [
                    $fields['app_id'], $fields['name'], $fields['package_name'], $fields['description'], $fields['category'],
                    $fields['icon_path'], $fields['current_version'], $fields['myket_url'], $fields['bazaar_url'],
                    $fields['website_url'], $fields['client_key_hash'], $fields['client_key_ciphertext'], $fields['client_key_prefix'],
                ]
            );
            foreach (self::MODULES as $key => $meta) {
                $enabled = array_key_exists($key, $requestedModules) ? (bool) $requestedModules[$key] : true;
                Database::execute(
                    'INSERT INTO application_modules (application_id, module_key, enabled, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                    [$id, $key, $enabled ? 1 : 0]
                );
            }
            RemoteConfigService::seedDefaults($id);
            OAuthService::ensureClientForApp(['id' => $id, 'app_id' => $appId, 'name' => $fields['name'], 'package_name' => $fields['package_name']]);
            AuditService::owner($ownerId, 'app.registered', 'application', $appId, ['name' => $fields['name'], 'package_name' => $fields['package_name']], $ipHash);
            NotificationService::create(
                'app_registered',
                'success',
                'Application registered',
                "{$fields['name']} ({$fields['package_name']}) is now provisioned with App ID {$appId}.",
                '/owner/apps/detail/?id=' . $appId,
                'on_new_app'
            );
            return $id;
        });

        $app = self::requireRawById($appDbId);
        return [
            'app' => self::serialize($app),
            'client_api_key' => $clientKey,
            'key_note' => 'Store this public client key in the app. It can be revealed again from the dashboard by the owner.',
        ];
    }

    public static function update(array $app, array $data, int $ownerId, ?string $ipHash = null): array
    {
        $allowed = ['name', 'package_name', 'description', 'category', 'current_version', 'myket_url', 'bazaar_url', 'website_url'];
        $updates = [];
        foreach ($allowed as $field) {
            if (array_key_exists($field, $data)) {
                $updates[$field] = $field === 'package_name' ? strtolower((string) $data[$field]) : $data[$field];
            }
        }
        if (isset($updates['package_name']) && $updates['package_name'] !== $app['package_name']) {
            $exists = Database::fetch('SELECT id FROM applications WHERE package_name = ? AND id <> ?', [$updates['package_name'], $app['id']]);
            if ($exists) {
                throw ApiException::validation(['package_name' => ['This package name is already registered in ARION.']]);
            }
        }
        $oldIcon = $app['icon_path'];
        if (array_key_exists('icon', $data) && is_string($data['icon']) && $data['icon'] !== '') {
            $updates['icon_path'] = self::saveImageFromDataUrl($data['icon'], 'icons', $app['app_id']);
        }
        if ($updates === []) {
            return self::serialize($app);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $app['id'];
        Database::execute("UPDATE applications SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        if (isset($updates['icon_path']) && $oldIcon && $oldIcon !== $updates['icon_path']) {
            self::deleteStoredFile((string) $oldIcon);
        }
        AuditService::owner($ownerId, 'app.updated', 'application', $app['app_id'], ['fields' => array_keys($updates)], $ipHash);
        return self::serialize(self::requireRawById((int) $app['id']));
    }

    public static function setStatus(array $app, string $status, int $ownerId, ?string $ipHash = null): array
    {
        if (!in_array($status, ['active', 'disabled'], true)) {
            throw ApiException::validation(['status' => ['Status must be active or disabled.']]);
        }
        Database::execute('UPDATE applications SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$status, $app['id']]);
        AuditService::owner($ownerId, $status === 'active' ? 'app.enabled' : 'app.disabled', 'application', $app['app_id'], [], $ipHash);
        NotificationService::create(
            'app_status',
            $status === 'active' ? 'success' : 'warning',
            $status === 'active' ? 'Application enabled' : 'Application disabled',
            "{$app['name']} was " . ($status === 'active' ? 'enabled' : 'disabled') . '.',
            '/owner/apps/detail/?id=' . $app['app_id'],
            null
        );
        return self::serialize(self::requireRawById((int) $app['id']));
    }

    public static function regenerateKey(array $app, int $ownerId, ?string $ipHash = null): array
    {
        $clientKey = Crypto::generateClientKey();
        $prefix = substr($clientKey, 0, 22);
        Database::execute(
            'UPDATE applications SET client_key_hash = ?, client_key_ciphertext = ?, client_key_prefix = ?, client_key_rotated_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [Crypto::hashKey($clientKey), Crypto::encrypt($clientKey), $prefix, $app['id']]
        );
        AuditService::owner($ownerId, 'app.key_regenerated', 'application', $app['app_id'], [], $ipHash);
        NotificationService::create(
            'key_rotated',
            'warning',
            'API key regenerated',
            "The public client key for {$app['name']} was regenerated. Previous keys no longer work.",
            '/owner/apps/detail/?id=' . $app['app_id'],
            'on_key_rotated'
        );
        return [
            'client_api_key' => $clientKey,
            'client_key_prefix' => $prefix,
            'rotated_at' => gmdate('Y-m-d H:i:s'),
        ];
    }

    public static function revealKey(array $app, int $ownerId, ?string $ipHash = null): array
    {
        try {
            $key = Crypto::decrypt((string) $app['client_key_ciphertext']);
        } catch (\Throwable) {
            throw ApiException::serviceUnavailable('Stored key could not be decrypted. Regenerate the key.', 'key_decrypt_failed');
        }
        AuditService::owner($ownerId, 'app.key_viewed', 'application', $app['app_id'], [], $ipHash);
        return ['client_api_key' => $key, 'client_key_prefix' => $app['client_key_prefix']];
    }

    /** Decrypt the public client key for generated AI instructions (audited by the controller). */
    public static function revealKeyForInstructions(array $app): string
    {
        try {
            return Crypto::decrypt((string) $app['client_key_ciphertext']);
        } catch (\Throwable) {
            throw ApiException::serviceUnavailable('Stored key could not be decrypted. Regenerate the key.', 'key_decrypt_failed');
        }
    }

    public static function setModules(array $app, array $input, int $ownerId, ?string $ipHash = null): array
    {
        $changed = [];
        foreach ($input as $key => $enabled) {
            if (!array_key_exists($key, self::MODULES)) {
                throw ApiException::validation(['modules' => ["Unknown module: {$key}."]]);
            }
            if (!is_bool($enabled)) {
                throw ApiException::validation(['modules' => ["Module {$key} must be a boolean."]]);
            }
            Database::execute(
                'INSERT INTO application_modules (application_id, module_key, enabled, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), updated_at = UTC_TIMESTAMP()',
                [$app['id'], $key, $enabled ? 1 : 0]
            );
            $changed[$key] = $enabled;
        }
        if ($changed === []) {
            throw ApiException::validation(['modules' => ['No modules were provided.']]);
        }
        AuditService::owner($ownerId, 'app.modules_updated', 'application', $app['app_id'], ['modules' => $changed], $ipHash);
        return ['modules' => self::modulesForApp((int) $app['id'])];
    }

    public static function saveImageFromDataUrl(string $dataUrl, string $folder, string $prefix): string
    {
        if (!preg_match('#^data:image/(png|jpe?g|webp);base64,(.+)$#s', $dataUrl, $m)) {
            throw ApiException::validation(['image' => ['Image must be a base64 PNG, JPEG or WebP data URL.']]);
        }
        $binary = base64_decode(preg_replace('/\s+/', '', $m[2]) ?? '', true);
        if ($binary === false || $binary === '') {
            throw ApiException::validation(['image' => ['Image data is not valid base64.']]);
        }
        if (strlen($binary) > 512 * 1024) {
            throw ApiException::validation(['image' => ['Image must be 512 KB or smaller.']]);
        }
        $allowed = ['image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp'];
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($binary);
        if (!is_string($mime) || !isset($allowed[$mime])) {
            throw ApiException::validation(['image' => ['Only PNG, JPEG and WebP images are allowed.']]);
        }
        $info = @getimagesizefromstring($binary);
        if ($info === false || $info[0] < 1 || $info[1] < 1 || $info[0] > 4096 || $info[1] > 4096) {
            throw ApiException::validation(['image' => ['Image is invalid or larger than 4096x4096 pixels.']]);
        }
        $folder = preg_replace('/[^a-z0-9_-]/', '', $folder) ?: 'misc';
        $safePrefix = preg_replace('/[^a-zA-Z0-9_-]/', '', $prefix) ?: 'file';
        $dir = self::uploadDir() . '/' . $folder;
        if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw ApiException::serviceUnavailable('Upload directory is not writable.', 'storage_unavailable');
        }
        $filename = $safePrefix . '_' . bin2hex(random_bytes(6)) . '.' . $allowed[$mime];
        if (@file_put_contents($dir . '/' . $filename, $binary) === false) {
            throw ApiException::serviceUnavailable('Unable to store uploaded image.', 'storage_unavailable');
        }
        return $folder . '/' . $filename;
    }

    public static function deleteStoredFile(string $relativePath): void
    {
        $clean = ltrim($relativePath, '/');
        if (str_contains($clean, '..')) {
            return;
        }
        $full = self::uploadDir() . '/' . $clean;
        if (is_file($full)) {
            @unlink($full);
        }
    }

    public static function iconSvg(array $app): string
    {
        $palettes = [
            ['#7c3aed', '#c084fc', '#1e1b4b'],
            ['#4f46e5', '#818cf8', '#172554'],
            ['#9333ea', '#f0abfc', '#2e1065'],
            ['#2563eb', '#60a5fa', '#172554'],
            ['#7e22ce', '#a855f7', '#1e1b4b'],
            ['#8b5cf6', '#38bdf8', '#0f172a'],
        ];
        $hash = crc32((string) $app['app_id']);
        $palette = $palettes[$hash % count($palettes)];
        $name = trim((string) $app['name']);
        $initial = $name !== '' ? mb_strtoupper(mb_substr($name, 0, 1)) : 'A';
        $initial = htmlspecialchars($initial, ENT_QUOTES | ENT_XML1, 'UTF-8');
        $c0 = $palette[0];
        $c1 = $palette[1];
        $c2 = $palette[2];
        return <<<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{$c0}"/>
      <stop offset="1" stop-color="{$c2}"/>
    </linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{$c1}"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.85"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="120" fill="url(#bg)"/>
  <circle cx="256" cy="256" r="168" fill="none" stroke="url(#ring)" stroke-width="10" opacity="0.55"/>
  <ellipse cx="256" cy="256" rx="200" ry="74" fill="none" stroke="url(#ring)" stroke-width="8" opacity="0.45" transform="rotate(-24 256 256)"/>
  <text x="256" y="322" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="220" font-weight="800" fill="#ffffff">{$initial}</text>
</svg>
SVG;
    }

    public static function list(array $filters = []): array
    {
        $where = [];
        $params = [];
        if (!empty($filters['search'])) {
            $like = '%' . self::escapeLike((string) $filters['search']) . '%';
            $where[] = '(a.name LIKE ? OR a.package_name LIKE ? OR a.app_id LIKE ?)';
            array_push($params, $like, $like, $like);
        }
        if (!empty($filters['status']) && in_array($filters['status'], ['active', 'disabled'], true)) {
            $where[] = 'a.status = ?';
            $params[] = $filters['status'];
        }
        if (!empty($filters['category'])) {
            $where[] = 'a.category = ?';
            $params[] = $filters['category'];
        }
        $sql = 'SELECT a.* FROM applications a' . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY a.created_at DESC, a.id DESC';
        $apps = Database::fetchAll($sql, $params);
        if ($apps === []) {
            return [];
        }
        $ids = array_map(fn (array $a) => (int) $a['id'], $apps);
        $ph = Database::placeholders($ids);

        $stats = [
            'events_7d' => [], 'events_24h' => [], 'users_7d' => [], 'sessions_7d' => [],
            'modules' => [], 'reported' => [], 'schemas' => [], 'records' => [], 'errors' => [],
        ];
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM events WHERE application_id IN ($ph) AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['events_7d'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM events WHERE application_id IN ($ph) AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['events_24h'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(DISTINCT installation_id) c FROM events WHERE application_id IN ($ph) AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['users_7d'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM sessions WHERE application_id IN ($ph) AND started_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['sessions_7d'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, module_key FROM application_modules WHERE application_id IN ($ph) AND enabled = 1",
            $ids
        ) as $r) {
            $stats['modules'][(int) $r['application_id']][] = $r['module_key'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, modules FROM sdk_connections WHERE application_id IN ($ph) ORDER BY last_seen_at DESC",
            $ids
        ) as $r) {
            $appIdInt = (int) $r['application_id'];
            if (!isset($stats['reported'][$appIdInt])) {
                $decoded = json_decode((string) $r['modules'], true);
                $stats['reported'][$appIdInt] = is_array($decoded) ? $decoded : [];
            }
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM record_schemas WHERE application_id IN ($ph) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['schemas'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM dynamic_records WHERE application_id IN ($ph) GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['records'][(int) $r['application_id']] = (int) $r['c'];
        }
        foreach (Database::fetchAll(
            "SELECT application_id, COUNT(*) c FROM error_reports WHERE application_id IN ($ph) AND status = 'open' GROUP BY application_id",
            $ids
        ) as $r) {
            $stats['errors'][(int) $r['application_id']] = (int) $r['c'];
        }

        return array_map(function (array $app) use ($stats): array {
            $id = (int) $app['id'];
            $enabledModules = array_values(array_filter(array_keys(self::MODULES), fn (string $k) => in_array($k, $stats['modules'][$id] ?? [], true)));
            // Modules without a row default to enabled.
            foreach (array_keys(self::MODULES) as $k) {
                if (!in_array($k, $enabledModules, true)) {
                    $row = Database::fetch('SELECT enabled FROM application_modules WHERE application_id = ? AND module_key = ?', [$id, $k]);
                    if ($row === null) {
                        $enabledModules[] = $k;
                    }
                }
            }
            $reported = $stats['reported'][$id] ?? [];
            return self::serialize($app, [
                'summary' => [
                    'events_24h' => $stats['events_24h'][$id] ?? 0,
                    'events_7d' => $stats['events_7d'][$id] ?? 0,
                    'active_users_7d' => $stats['users_7d'][$id] ?? 0,
                    'sessions_7d' => $stats['sessions_7d'][$id] ?? 0,
                    'schemas_count' => $stats['schemas'][$id] ?? 0,
                    'records_count' => $stats['records'][$id] ?? 0,
                    'open_errors' => $stats['errors'][$id] ?? 0,
                    'enabled_modules' => $enabledModules,
                    'reported_modules' => array_values($reported),
                ],
            ]);
        }, $apps);
    }

    public static function detail(array $app): array
    {
        $id = (int) $app['id'];
        $modules = self::modulesForApp($id);

        $connections = Database::fetchAll(
            'SELECT installation_uid, sdk_version, app_version, platform, os_version, device_model, locale, modules, connected_at, last_seen_at
             FROM sdk_connections WHERE application_id = ? ORDER BY last_seen_at DESC LIMIT 8',
            [$id]
        );
        $latestModules = null;
        foreach ($connections as &$conn) {
            $decoded = json_decode((string) $conn['modules'], true);
            $conn['modules'] = is_array($decoded) ? array_values($decoded) : [];
            if ($latestModules === null) {
                $latestModules = $conn['modules'];
            }
        }
        unset($conn);
        $latestModules = $latestModules ?? [];
        $enabledKeys = array_values(array_map(fn (array $m) => $m['key'], array_filter($modules, fn (array $m) => $m['enabled'])));
        $verifiedModules = array_values(array_intersect($enabledKeys, $latestModules));
        $pendingModules = array_values(array_diff($enabledKeys, $latestModules));
        $hasConnection = $connections !== [];
        $verification = [
            'sdk_connected' => $hasConnection,
            'latest_sdk_version' => $connections[0]['sdk_version'] ?? null,
            'latest_app_version' => $connections[0]['app_version'] ?? null,
            'reported_modules' => $latestModules,
            'verified_modules' => $verifiedModules,
            'pending_modules' => $pendingModules,
            'modules_verified' => $hasConnection && $pendingModules === [],
            'last_seen_at' => $connections[0]['last_seen_at'] ?? null,
        ];

        $stats = [
            'events_24h' => (int) Database::value('SELECT COUNT(*) FROM events WHERE application_id = ? AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)', [$id]),
            'events_7d' => (int) Database::value('SELECT COUNT(*) FROM events WHERE application_id = ? AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)', [$id]),
            'events_total' => (int) Database::value('SELECT COUNT(*) FROM events WHERE application_id = ?', [$id]),
            'active_users_24h' => (int) Database::value('SELECT COUNT(DISTINCT installation_id) FROM events WHERE application_id = ? AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)', [$id]),
            'active_users_7d' => (int) Database::value('SELECT COUNT(DISTINCT installation_id) FROM events WHERE application_id = ? AND occurred_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)', [$id]),
            'users_total' => (int) Database::value('SELECT COUNT(*) FROM installations WHERE application_id = ?', [$id]),
            'sessions_total' => (int) Database::value('SELECT COUNT(*) FROM sessions WHERE application_id = ?', [$id]),
            'sessions_7d' => (int) Database::value('SELECT COUNT(*) FROM sessions WHERE application_id = ? AND started_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)', [$id]),
            'records_total' => (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE application_id = ?', [$id]),
            'open_errors' => (int) Database::value("SELECT COUNT(*) FROM error_reports WHERE application_id = ? AND status = 'open'", [$id]),
            'campaigns_total' => (int) Database::value('SELECT COUNT(DISTINCT c.id) FROM campaigns c LEFT JOIN campaign_sources s ON s.campaign_id = c.id WHERE s.application_id = ?', [$id]),
            'schemas_total' => (int) Database::value('SELECT COUNT(*) FROM record_schemas WHERE application_id = ?', [$id]),
        ];

        $recentEvents = Database::fetchAll(
            'SELECT e.id, e.name, e.occurred_at, e.app_version, e.session_id, i.installation_uid, i.external_user_id
             FROM events e LEFT JOIN installations i ON i.id = e.installation_id
             WHERE e.application_id = ? ORDER BY e.occurred_at DESC, e.id DESC LIMIT 10',
            [$id]
        );
        $recentErrors = Database::fetchAll(
            'SELECT id, message, app_version, sdk_version, occurred_at, received_at, status FROM error_reports
             WHERE application_id = ? ORDER BY received_at DESC LIMIT 5',
            [$id]
        );
        $schemas = Database::fetchAll(
            'SELECT s.id, s.name, s.description, s.version, s.enabled, s.retention_days,
                    (SELECT COUNT(*) FROM dynamic_records r WHERE r.schema_id = s.id) AS records_count
             FROM record_schemas s WHERE s.application_id = ? ORDER BY s.name',
            [$id]
        );
        $schemas = array_map(fn (array $s) => [
            'id' => (int) $s['id'],
            'name' => $s['name'],
            'description' => $s['description'],
            'version' => (int) $s['version'],
            'enabled' => (bool) $s['enabled'],
            'retention_days' => $s['retention_days'] !== null ? (int) $s['retention_days'] : null,
            'records_count' => (int) $s['records_count'],
        ], $schemas);

        $config = RemoteConfigService::clientPayload($id);
        $client = OAuthService::ensureClientForApp($app);
        $oauthInfo = [
            'enabled' => $client['status'] === 'active' && $app['status'] === 'active',
            'client_id' => $client['client_id'],
            'redirect_uris' => $client['redirect_uris'],
            'allowed_scopes' => $client['allowed_scopes'],
            'status' => $client['status'],
        ];

        return self::serialize($app, [
            'oauth' => $oauthInfo,
            'modules' => $modules,
            'verification' => $verification,
            'sdk_connections' => $connections,
            'stats' => $stats,
            'recent_events' => array_map(fn (array $e) => [
                'id' => (int) $e['id'],
                'name' => $e['name'],
                'occurred_at' => $e['occurred_at'],
                'app_version' => $e['app_version'],
                'installation_uid' => $e['installation_uid'],
                'external_user_id' => $e['external_user_id'],
            ], $recentEvents),
            'recent_errors' => array_map(fn (array $e) => [
                'id' => (int) $e['id'],
                'message' => $e['message'],
                'app_version' => $e['app_version'],
                'sdk_version' => $e['sdk_version'],
                'occurred_at' => $e['occurred_at'],
                'status' => $e['status'],
            ], $recentErrors),
            'schemas' => $schemas,
            'config' => [
                'version' => $config['version'],
                'maintenance_mode' => $config['config']->maintenance_mode ?? false,
                'branding' => $config['config']->branding ?? null,
                'ad_placements' => $config['config']->ad_placements ?? null,
            ],
        ]);
    }

    /**
     * Delete application data by scope. The application itself is preserved.
     * @return array<string,int> deleted counts
     */
    public static function purgeData(array $app, array $scopes, string $confirm, int $ownerId, ?string $ipHash = null): array
    {
        if ($confirm !== $app['package_name']) {
            throw ApiException::validation(['confirm' => ['Type the exact package name to confirm data deletion.']]);
        }
        $allowed = ['events', 'sessions', 'users', 'records', 'errors', 'ads', 'test_data'];
        if (in_array('all_data', $scopes, true)) {
            $scopes = ['events', 'sessions', 'users', 'records', 'errors', 'ads'];
        }
        $scopes = array_values(array_unique(array_intersect($scopes, $allowed)));
        if ($scopes === []) {
            throw ApiException::validation(['scopes' => ['Select at least one data scope to delete.']]);
        }
        $id = (int) $app['id'];
        $counts = Database::transaction(function () use ($id, $scopes, $app, $ownerId, $ipHash, $allowed): array {
            $counts = array_fill_keys($allowed, 0);
            if (in_array('test_data', $scopes, true)) {
                $counts['test_data'] = 1;
                $counts = array_merge($counts, self::resetTestData($id));
                AuditService::owner($ownerId, 'app.test_data_reset', 'application', $app['app_id'], ['deleted' => $counts], $ipHash);
                return $counts;
            }
            if (in_array('ads', $scopes, true)) {
                $counts['ads'] += Database::execute('DELETE FROM ad_clicks WHERE application_id = ?', [$id]);
                $counts['ads'] += Database::execute('DELETE FROM ad_impressions WHERE application_id = ?', [$id]);
            }
            if (in_array('events', $scopes, true)) {
                $counts['events'] = Database::execute('DELETE FROM events WHERE application_id = ?', [$id]);
            }
            if (in_array('sessions', $scopes, true)) {
                $counts['sessions'] = Database::execute('DELETE FROM sessions WHERE application_id = ?', [$id]);
            }
            if (in_array('users', $scopes, true)) {
                $counts['users'] = Database::execute('DELETE FROM installations WHERE application_id = ?', [$id]);
                Database::execute('DELETE FROM sdk_connections WHERE application_id = ?', [$id]);
                // Any remaining events/records now have installation_id = NULL through foreign keys.
            }
            if (in_array('records', $scopes, true)) {
                $counts['records'] = Database::execute('DELETE FROM dynamic_records WHERE application_id = ?', [$id]);
            }
            if (in_array('errors', $scopes, true)) {
                $counts['errors'] = Database::execute('DELETE FROM error_reports WHERE application_id = ?', [$id]);
            }
            AuditService::owner($ownerId, 'app.data_purged', 'application', $app['app_id'], ['scopes' => $scopes, 'deleted' => $counts], $ipHash);
            return $counts;
        });
        if (in_array('test_data', $scopes, true)) {
            NotificationService::create('test_data_reset', 'success', 'Test data reset', "Test data for {$app['name']} was reset. The app is clean for production.", '/owner/apps/detail/?id=' . $app['app_id'], null);
        } else {
            NotificationService::create('data_purged', 'warning', 'Application data deleted', "Data was deleted for {$app['name']} (" . implode(', ', $scopes) . ').', '/owner/apps/detail/?id=' . $app['app_id'], null);
        }
        return $counts;
    }

    /**
     * Reset every test/usage artifact for an application while keeping the app,
     * keys, OAuth client, modules, config, schemas and achievement/point definitions.
     * Used after a testing phase before real users start using the app.
     *
     * @return array<string,int>
     */
    private static function resetTestData(int $appDbId): array
    {
        $counts = [
            'ads' => 0,
            'events' => 0,
            'sessions' => 0,
            'users' => 0,
            'sdk_connections' => 0,
            'records' => 0,
            'errors' => 0,
            'versions' => 0,
            'cloud_sync' => 0,
            'connections' => 0,
            'consents' => 0,
            'tokens' => 0,
            'achievements' => 0,
            'points' => 0,
        ];

        $counts['ads'] += Database::execute('DELETE FROM ad_clicks WHERE application_id = ?', [$appDbId]);
        $counts['ads'] += Database::execute('DELETE FROM ad_impressions WHERE application_id = ?', [$appDbId]);
        $counts['events'] = Database::execute('DELETE FROM events WHERE application_id = ?', [$appDbId]);
        $counts['sessions'] = Database::execute('DELETE FROM sessions WHERE application_id = ?', [$appDbId]);
        $counts['records'] = Database::execute('DELETE FROM dynamic_records WHERE application_id = ?', [$appDbId]);
        $counts['errors'] = Database::execute('DELETE FROM error_reports WHERE application_id = ?', [$appDbId]);
        $counts['versions'] = Database::execute('DELETE FROM application_versions WHERE application_id = ?', [$appDbId]);
        $counts['cloud_sync'] += Database::execute('DELETE FROM cloud_sync_items WHERE application_id = ?', [$appDbId]);
        $counts['cloud_sync'] += Database::execute('DELETE FROM cloud_sync_users WHERE application_id = ?', [$appDbId]);

        // Revoke/remove test app sessions, consents and OAuth tokens so test accounts reconnect cleanly.
        $counts['tokens'] += Database::execute('DELETE FROM oauth_access_tokens WHERE application_id = ?', [$appDbId]);
        $counts['tokens'] += Database::execute('DELETE FROM oauth_refresh_tokens WHERE application_id = ?', [$appDbId]);
        $counts['tokens'] += Database::execute('DELETE FROM oauth_authorization_codes WHERE application_id = ?', [$appDbId]);
        $counts['consents'] = Database::execute('DELETE FROM user_consents WHERE application_id = ?', [$appDbId]);
        $counts['connections'] = Database::execute('DELETE FROM user_app_connections WHERE application_id = ?', [$appDbId]);

        // Remove gamification earned from test events for this app and recalculate affected balances.
        $counts['achievements'] += Database::execute(
            'DELETE ua FROM user_achievements ua JOIN achievements ac ON ac.id = ua.achievement_id WHERE ac.application_id = ?',
            [$appDbId]
        );
        $counts['achievements'] += Database::execute('DELETE FROM user_achievements WHERE application_id = ?', [$appDbId]);
        Database::execute(
            'DELETE uf FROM user_featured_achievements uf JOIN achievements ac ON ac.id = uf.achievement_id WHERE ac.application_id = ?',
            [$appDbId]
        );
        $affectedUsers = array_map('intval', array_column(
            Database::fetchAll('SELECT DISTINCT user_id FROM points_ledger WHERE application_id = ?', [$appDbId]),
            'user_id'
        ));
        $counts['points'] = Database::execute('DELETE FROM points_ledger WHERE application_id = ?', [$appDbId]);
        foreach ($affectedUsers as $userId) {
            Database::execute(
                'UPDATE arion_users SET points_balance = (SELECT COALESCE(SUM(points), 0) FROM points_ledger WHERE user_id = ?) WHERE id = ?',
                [$userId, $userId]
            );
        }

        // Installations last (identity links cascade; remaining references are nulled by FKs).
        $counts['users'] = Database::execute('DELETE FROM installations WHERE application_id = ?', [$appDbId]);
        $counts['sdk_connections'] = Database::execute('DELETE FROM sdk_connections WHERE application_id = ?', [$appDbId]);

        // Reset connection state/version so the app starts from "never connected" after its test phase.
        Database::execute(
            'UPDATE applications SET sdk_version = NULL, first_connected_at = NULL, last_connected_at = NULL, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$appDbId]
        );

        return $counts;
    }

    public static function delete(array $app, string $confirm, int $ownerId, ?string $ipHash = null): void
    {
        if ($confirm !== $app['package_name']) {
            throw ApiException::validation(['confirm' => ['Type the exact package name to confirm application deletion.']]);
        }
        $icon = $app['icon_path'];
        $name = $app['name'];
        $appId = $app['app_id'];
        Database::execute('DELETE FROM applications WHERE id = ?', [$app['id']]);
        if ($icon) {
            self::deleteStoredFile((string) $icon);
        }
        AuditService::owner($ownerId, 'app.deleted', 'application', $appId, ['name' => $name], $ipHash);
        NotificationService::create('app_deleted', 'warning', 'Application deleted', "{$name} ({$appId}) and all of its data were deleted.", '/owner/apps/', null);
    }

    public static function escapeLike(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }
}
