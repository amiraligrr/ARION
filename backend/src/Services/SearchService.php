<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\Database;

final class SearchService
{
    public static function search(string $query): array
    {
        $query = trim($query);
        if (mb_strlen($query) < 2) {
            return ['apps' => [], 'schemas' => [], 'campaigns' => []];
        }
        $query = mb_substr($query, 0, 80);
        $like = '%' . AppService::escapeLike($query) . '%';

        $apps = Database::fetchAll(
            'SELECT id, app_id, name, package_name, icon_path, status FROM applications
             WHERE name LIKE ? OR package_name LIKE ? OR app_id LIKE ?
             ORDER BY name ASC LIMIT 6',
            [$like, $like, $like]
        );
        $schemas = Database::fetchAll(
            'SELECT s.id, s.name, s.description, a.app_id, a.name AS app_name, a.icon_path,
                    (SELECT COUNT(*) FROM dynamic_records r WHERE r.schema_id = s.id) AS records_count
             FROM record_schemas s JOIN applications a ON a.id = s.application_id
             WHERE s.name LIKE ? OR s.description LIKE ? OR a.name LIKE ?
             ORDER BY s.name ASC LIMIT 6',
            [$like, $like, $like]
        );
        $campaigns = Database::fetchAll(
            'SELECT id, name, title, active, starts_at, ends_at FROM campaigns
             WHERE name LIKE ? OR title LIKE ?
             ORDER BY created_at DESC LIMIT 6',
            [$like, $like]
        );

        return [
            'apps' => array_map(fn (array $a) => [
                'app_id' => $a['app_id'],
                'name' => $a['name'],
                'package_name' => $a['package_name'],
                'icon_url' => AppService::iconUrl($a),
                'status' => $a['status'],
            ], $apps),
            'schemas' => array_map(fn (array $s) => [
                'id' => (int) $s['id'],
                'name' => $s['name'],
                'description' => $s['description'],
                'app_id' => $s['app_id'],
                'app_name' => $s['app_name'],
                'icon_url' => AppService::iconUrl($s),
                'records_count' => (int) $s['records_count'],
            ], $schemas),
            'campaigns' => array_map(fn (array $c) => [
                'id' => (int) $c['id'],
                'name' => $c['name'],
                'title' => $c['title'],
                'effective_status' => AdService::effectiveStatus($c),
            ], $campaigns),
        ];
    }
}
