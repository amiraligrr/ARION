<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Settings;

final class HealthService
{
    public const STATUS_LABELS = [
        'operational' => 'Operational',
        'warning' => 'Warning',
        'error' => 'Error',
        'unavailable' => 'Unavailable',
    ];

    /** Lightweight public health probe. */
    public static function publicHealth(): array
    {
        $dbOk = true;
        try {
            Database::value('SELECT 1');
        } catch (\Throwable) {
            $dbOk = false;
        }
        return [
            'status' => $dbOk ? 'operational' : 'unavailable',
            'service' => 'ARION API',
            'version' => 'v1',
            'sdk_version' => AppService::currentSdkVersion(),
            'database' => $dbOk ? 'operational' : 'unavailable',
            'time' => gmdate('c'),
        ];
    }

    /** Compact component summary for the Overview page. */
    public static function summary(): array
    {
        try {
            $details = self::details();
            $components = [];
            foreach ($details['components'] as $component) {
                $components[] = [
                    'key' => $component['key'],
                    'label' => $component['label'],
                    'status' => $component['status'],
                    'status_label' => self::STATUS_LABELS[$component['status']] ?? $component['status'],
                    'summary' => $component['summary'],
                ];
            }
            return [
                'status' => $details['status'],
                'status_label' => self::STATUS_LABELS[$details['status']] ?? $details['status'],
                'checked_at' => $details['checked_at'],
                'components' => $components,
            ];
        } catch (\Throwable) {
            return [
                'status' => 'error',
                'status_label' => 'Error',
                'checked_at' => gmdate('c'),
                'components' => [],
            ];
        }
    }

    public static function details(): array
    {
        $components = [];

        // Backend
        $components[] = [
            'key' => 'backend',
            'label' => 'Backend API',
            'status' => 'operational',
            'summary' => 'PHP ' . PHP_VERSION . ' responding normally',
            'metrics' => ['php_version' => PHP_VERSION, 'environment' => Env::get('ARION_ENV', 'production')],
        ];

        // Database
        $t0 = microtime(true);
        $dbOk = true;
        try {
            Database::value('SELECT 1');
        } catch (\Throwable) {
            $dbOk = false;
        }
        $latency = round((microtime(true) - $t0) * 1000, 2);
        $components[] = [
            'key' => 'database',
            'label' => 'Database',
            'status' => $dbOk ? ($latency > 200 ? 'warning' : 'operational') : 'unavailable',
            'summary' => $dbOk ? "Connected · {$latency} ms" : 'Connection failed',
            'metrics' => ['latency_ms' => $latency],
        ];

        // API traffic (last 24h)
        $api = Database::fetch(
            'SELECT COUNT(*) total,
                    COALESCE(SUM(status_code >= 500), 0) errors5xx,
                    COALESCE(SUM(status_code >= 400 AND status_code < 500), 0) errors4xx,
                    COALESCE(AVG(duration_ms), 0) avg_ms,
                    COALESCE(MAX(duration_ms), 0) max_ms
             FROM api_logs WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)'
        );
        $apiTotal = (int) $api['total'];
        $api5xx = (int) $api['errors5xx'];
        $errorRate = $apiTotal > 0 ? round($api5xx / $apiTotal * 100, 2) : 0.0;
        $apiStatus = $errorRate >= 10 ? 'error' : ($errorRate >= 3 ? 'warning' : 'operational');
        $components[] = [
            'key' => 'api',
            'label' => 'API status',
            'status' => $apiStatus,
            'summary' => $apiTotal > 0 ? "{$apiTotal} requests / 24h · {$errorRate}% 5xx" : 'No API traffic in the last 24 hours',
            'metrics' => [
                'requests_24h' => $apiTotal,
                'errors_5xx_24h' => $api5xx,
                'errors_4xx_24h' => (int) $api['errors4xx'],
                'error_rate_24h' => $errorRate,
                'avg_latency_ms_24h' => round((float) $api['avg_ms'], 1),
                'max_latency_ms_24h' => round((float) $api['max_ms'], 1),
            ],
        ];

        // Event ingestion
        $events1h = (int) Database::value('SELECT COUNT(*) FROM events WHERE received_at >= (UTC_TIMESTAMP() - INTERVAL 1 HOUR)');
        $events24h = (int) Database::value('SELECT COUNT(*) FROM events WHERE received_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)');
        $events7d = (int) Database::value('SELECT COUNT(*) FROM events WHERE received_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)');
        $lastEvent = Database::value('SELECT MAX(received_at) FROM events');
        $appsCount = (int) Database::value('SELECT COUNT(*) FROM applications');
        if ($appsCount === 0) {
            $ingestStatus = 'operational';
            $ingestSummary = 'Ready — no applications registered yet';
        } elseif ($events24h > 0) {
            $ingestStatus = 'operational';
            $ingestSummary = "{$events24h} events received in the last 24h";
        } elseif ($events7d > 0) {
            $ingestStatus = 'warning';
            $ingestSummary = 'No events in the last 24h (last event within 7 days)';
        } else {
            $ingestStatus = 'warning';
            $ingestSummary = 'No events received in the last 7 days';
        }
        $components[] = [
            'key' => 'ingestion',
            'label' => 'Event ingestion',
            'status' => $ingestStatus,
            'summary' => $ingestSummary,
            'metrics' => [
                'events_1h' => $events1h,
                'events_24h' => $events24h,
                'events_7d' => $events7d,
                'last_event_at' => $lastEvent,
            ],
        ];

        // SDK connections
        $connections = (int) Database::value('SELECT COUNT(DISTINCT application_id) FROM sdk_connections WHERE last_seen_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)');
        $connections7d = (int) Database::value('SELECT COUNT(DISTINCT application_id) FROM sdk_connections WHERE last_seen_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)');
        $activeApps = (int) Database::value("SELECT COUNT(*) FROM applications WHERE status = 'active'");
        $sdkVersions = Database::fetchAll('SELECT COALESCE(sdk_version, "unknown") AS sdk_version, COUNT(*) AS connections FROM sdk_connections GROUP BY sdk_version ORDER BY connections DESC LIMIT 10');
        if ($activeApps === 0) {
            $sdkStatus = 'operational';
            $sdkSummary = 'No applications to connect yet';
        } elseif ($connections7d > 0) {
            $sdkStatus = 'operational';
            $sdkSummary = "{$connections} app(s) connected in the last 24h · {$connections7d} in 7 days";
        } else {
            $sdkStatus = 'warning';
            $sdkSummary = 'No SDK connections in the last 7 days';
        }
        $components[] = [
            'key' => 'sdk',
            'label' => 'SDK connections',
            'status' => $sdkStatus,
            'summary' => $sdkSummary,
            'metrics' => [
                'apps_connected_24h' => $connections,
                'apps_connected_7d' => $connections7d,
                'active_apps' => $activeApps,
                'sdk_versions' => array_map(fn (array $r) => ['version' => $r['sdk_version'], 'connections' => (int) $r['connections']], $sdkVersions),
            ],
        ];

        // Storage
        $dbBytes = (int) Database::value('SELECT COALESCE(SUM(data_length + index_length), 0) FROM information_schema.TABLES WHERE table_schema = DATABASE()');
        $uploadsBytes = BackupService::directorySize(AppService::uploadDir());
        $backupsBytes = BackupService::directorySize(BackupService::dir());
        $diskFree = @disk_free_space(BackupService::dir()) ?: (@disk_free_space(sys_get_temp_dir()) ?: 0);
        $diskTotal = @disk_total_space(BackupService::dir()) ?: (@disk_total_space(sys_get_temp_dir()) ?: 0);
        $diskUsedPct = $diskTotal > 0 ? round((1 - $diskFree / $diskTotal) * 100, 1) : 0.0;
        $storageStatus = $diskUsedPct >= 95 ? 'error' : ($diskUsedPct >= 85 ? 'warning' : 'operational');
        $components[] = [
            'key' => 'storage',
            'label' => 'Storage',
            'status' => $storageStatus,
            'summary' => 'Database ' . BackupService::formatBytes($dbBytes) . ' · Uploads ' . BackupService::formatBytes($uploadsBytes) . " · Disk {$diskUsedPct}% used",
            'metrics' => [
                'database_bytes' => $dbBytes,
                'uploads_bytes' => $uploadsBytes,
                'backups_bytes' => $backupsBytes,
                'disk_free_bytes' => (int) $diskFree,
                'disk_total_bytes' => (int) $diskTotal,
                'disk_used_percent' => $diskUsedPct,
            ],
        ];

        // Background jobs
        $jobs = JobService::status();
        $jobsStatus = 'operational';
        $jobsSummary = 'All background jobs healthy';
        $never = array_filter($jobs, fn (array $j) => $j['last_status'] === 'never');
        $errored = array_filter($jobs, fn (array $j) => $j['last_status'] === 'error');
        $backupEnabled = (bool) Settings::get('backup.enabled', false);
        if ($errored !== []) {
            $jobsStatus = 'error';
            $jobsSummary = count($errored) . ' background job(s) failed on the last run';
        } elseif ($never !== []) {
            $jobsStatus = 'warning';
            $jobsSummary = 'Worker has not run yet — start the worker service';
        } elseif (!$backupEnabled) {
            $jobsSummary = 'Retention worker healthy · scheduled backups disabled';
        }
        $components[] = [
            'key' => 'jobs',
            'label' => 'Background jobs',
            'status' => $jobsStatus,
            'summary' => $jobsSummary,
            'metrics' => ['jobs' => $jobs, 'backup_enabled' => $backupEnabled],
        ];

        // Overall
        $overall = 'operational';
        foreach ($components as $component) {
            if (in_array($component['status'], ['error', 'unavailable'], true)) {
                $overall = 'error';
                break;
            }
            if ($component['status'] === 'warning') {
                $overall = 'warning';
            }
        }

        // Recent API errors
        $recentErrors = Database::fetchAll(
            'SELECT l.id, l.request_id, l.method, l.path, l.status_code, l.duration_ms, l.error_code, l.created_at, a.app_id, a.name AS app_name
             FROM api_logs l LEFT JOIN applications a ON a.id = l.application_id
             WHERE l.status_code >= 400 ORDER BY l.id DESC LIMIT 20'
        );
        $recentErrors = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'request_id' => $r['request_id'],
            'method' => $r['method'],
            'path' => $r['path'],
            'status_code' => (int) $r['status_code'],
            'duration_ms' => round((float) $r['duration_ms'], 1),
            'error_code' => $r['error_code'],
            'created_at' => $r['created_at'],
            'app_id' => $r['app_id'],
            'app_name' => $r['app_name'],
        ], $recentErrors);

        // Volume series (last 7 days) + status breakdown (24h)
        $reqRows = Database::fetchAll(
            'SELECT DATE(created_at) d, COUNT(*) total, COALESCE(SUM(status_code >= 400), 0) errors, COALESCE(AVG(duration_ms), 0) avg_ms
             FROM api_logs WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY) GROUP BY DATE(created_at)'
        );
        $reqMap = array_column($reqRows, null, 'd');
        $requestSeries = [];
        for ($i = 6; $i >= 0; $i--) {
            $date = gmdate('Y-m-d', time() - $i * 86400);
            $row = $reqMap[$date] ?? null;
            $requestSeries[] = [
                'date' => $date,
                'requests' => (int) ($row['total'] ?? 0),
                'errors' => (int) ($row['errors'] ?? 0),
                'avg_latency_ms' => round((float) ($row['avg_ms'] ?? 0), 1),
            ];
        }
        $statusBreakdown = Database::fetch(
            'SELECT COALESCE(SUM(status_code < 300), 0) s2xx, COALESCE(SUM(status_code >= 300 AND status_code < 400), 0) s3xx,
                    COALESCE(SUM(status_code >= 400 AND status_code < 500), 0) s4xx, COALESCE(SUM(status_code >= 500), 0) s5xx
             FROM api_logs WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)'
        );

        // p95 latency over last 24h
        $p95 = 0.0;
        if ($apiTotal > 0) {
            $offset = (int) floor($apiTotal * 0.95);
            $offset = min($offset, max(0, $apiTotal - 1));
            $p95 = (float) (Database::value('SELECT duration_ms FROM api_logs WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY) ORDER BY duration_ms ASC LIMIT 1 OFFSET ' . $offset) ?? 0);
        }
        $apiComponentIndex = 2;
        $components[$apiComponentIndex]['metrics']['p95_latency_ms_24h'] = round($p95, 1);
        $components[$apiComponentIndex]['metrics']['status_breakdown_24h'] = [
            '2xx' => (int) $statusBreakdown['s2xx'],
            '3xx' => (int) $statusBreakdown['s3xx'],
            '4xx' => (int) $statusBreakdown['s4xx'],
            '5xx' => (int) $statusBreakdown['s5xx'],
        ];

        $lastBackup = Database::fetch("SELECT * FROM backups ORDER BY created_at DESC, id DESC LIMIT 1");

        return [
            'status' => $overall,
            'status_label' => self::STATUS_LABELS[$overall] ?? $overall,
            'checked_at' => gmdate('c'),
            'components' => $components,
            'recent_api_errors' => $recentErrors,
            'request_series' => $requestSeries,
            'last_backup' => $lastBackup ? BackupService::format($lastBackup) : null,
            'jobs' => $jobs,
        ];
    }
}
