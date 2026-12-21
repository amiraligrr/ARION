<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Validator;

final class CatalogService
{
    public const RELEASE_STATUSES = ['released', 'beta', 'coming_soon', 'hidden'];

    public static function adminList(): array
    {
        $apps = Database::fetchAll('SELECT * FROM applications ORDER BY sort_order ASC, name ASC');
        return array_map(fn (array $app) => AppService::serialize($app, [
            'catalog' => [
                'listed' => (bool) $app['catalog_listed'],
                'release_status' => $app['release_status'],
                'sort_order' => (int) $app['sort_order'],
            ],
        ]), $apps);
    }

    public static function update(array $app, array $data, int $ownerId, ?string $ipHash = null): array
    {
        $v = Validator::validate($data, [
            'description' => 'nullable|string|max:5000',
            'category' => 'nullable|string|in:' . implode(',', AppService::CATEGORIES),
            'current_version' => 'nullable|string|max:40',
            'myket_url' => 'nullable|url|max:500',
            'bazaar_url' => 'nullable|url|max:500',
            'website_url' => 'nullable|url|max:500',
            'catalog_listed' => 'nullable|boolean',
            'release_status' => 'nullable|string|in:' . implode(',', self::RELEASE_STATUSES),
            'sort_order' => 'nullable|integer|min:0|max:100000',
        ]);
        // Validator skips nullable fields absent from input; check presence for booleans / nullable URLs.
        $updates = [];
        foreach (['description', 'category', 'current_version', 'myket_url', 'bazaar_url', 'website_url'] as $field) {
            if (array_key_exists($field, $data)) {
                $updates[$field] = $data[$field] === '' ? null : ($v[$field] ?? null);
                if (in_array($field, ['category', 'current_version'], true) && $updates[$field] === null) {
                    throw ApiException::validation([$field => ['This field cannot be empty.']]);
                }
            }
        }
        if (array_key_exists('catalog_listed', $data)) {
            $updates['catalog_listed'] = ($data['catalog_listed'] ?? false) ? 1 : 0;
        }
        if (array_key_exists('release_status', $data)) {
            if (!in_array($data['release_status'], self::RELEASE_STATUSES, true)) {
                throw ApiException::validation(['release_status' => ['Invalid release status.']]);
            }
            $updates['release_status'] = $data['release_status'];
        }
        if (array_key_exists('sort_order', $data)) {
            if (!is_int($data['sort_order']) || $data['sort_order'] < 0) {
                throw ApiException::validation(['sort_order' => ['sort_order must be a non-negative integer.']]);
            }
            $updates['sort_order'] = $data['sort_order'];
        }
        $oldIcon = $app['icon_path'];
        if (isset($data['icon']) && is_string($data['icon']) && $data['icon'] !== '') {
            $updates['icon_path'] = AppService::saveImageFromDataUrl($data['icon'], 'icons', $app['app_id']);
        }
        if ($updates === []) {
            return AppService::serialize($app);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $app['id'];
        Database::execute("UPDATE applications SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        if (isset($updates['icon_path']) && $oldIcon && $oldIcon !== $updates['icon_path']) {
            AppService::deleteStoredFile((string) $oldIcon);
        }
        AuditService::owner($ownerId, 'catalog.updated', 'application', $app['app_id'], ['fields' => array_keys($updates)], $ipHash);
        return AppService::serialize(AppService::requireRawById((int) $app['id']));
    }

    public static function reorder(array $ids, int $ownerId, ?string $ipHash = null): array
    {
        if (!array_is_list($ids) || $ids === []) {
            throw ApiException::validation(['ids' => ['ids must be a non-empty ordered list of App IDs.']]);
        }
        $resolved = [];
        foreach ($ids as $appId) {
            if (!is_string($appId)) {
                throw ApiException::validation(['ids' => ['Each id must be an App ID string.']]);
            }
            $app = Database::fetch('SELECT id, app_id FROM applications WHERE app_id = ?', [$appId]);
            if (!$app) {
                throw ApiException::validation(['ids' => ["Unknown application: {$appId}."]]);
            }
            $resolved[] = $app;
        }
        Database::transaction(function () use ($resolved, $ownerId, $ipHash): void {
            foreach ($resolved as $index => $app) {
                Database::execute('UPDATE applications SET sort_order = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$index, $app['id']]);
            }
            AuditService::owner($ownerId, 'catalog.reordered', 'catalog', null, ['order' => array_column($resolved, 'app_id')], $ipHash);
        });
        return self::adminList();
    }

    public static function clientCatalog(array $requestingApp): array
    {
        $rows = Database::fetchAll(
            "SELECT * FROM applications
             WHERE status = 'active' AND catalog_listed = 1 AND release_status IN ('released','beta','coming_soon')
             ORDER BY sort_order ASC, name ASC"
        );
        return array_map(fn (array $a) => [
            'app_id' => $a['app_id'],
            'name' => $a['name'],
            'package_name' => $a['package_name'],
            'description' => $a['description'],
            'category' => $a['category'],
            'icon_url' => AppService::iconUrl($a),
            'current_version' => $a['current_version'],
            'release_status' => $a['release_status'],
            'myket_url' => $a['myket_url'],
            'bazaar_url' => $a['bazaar_url'],
            'website_url' => $a['website_url'],
            'is_self' => (int) $a['id'] === (int) $requestingApp['id'],
        ], $rows);
    }
}
