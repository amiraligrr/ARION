<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Core\Settings;
use Arion\Core\Validator;
use Arion\Http\Controller;
use Arion\Services\AnalyticsService;
use Arion\Services\AppService;
use Arion\Services\AuditService;
use Arion\Services\BackupService;
use Arion\Services\DocsService;
use Arion\Services\HealthService;
use Arion\Services\JobService;
use Arion\Services\NotificationService;
use Arion\Services\SearchService;

final class DashboardController extends Controller
{
    public function overview(Request $req, array $params): Response
    {
        return Response::data(AnalyticsService::dashboard());
    }

    public function search(Request $req, array $params): Response
    {
        return Response::data(SearchService::search((string) $req->queryString('q', '')));
    }

    public function notifications(Request $req, array $params): Response
    {
        return Response::data([
            'items' => NotificationService::list($req->queryInt('limit', 30, 1, 100)),
            'unread' => NotificationService::unreadCount(),
        ]);
    }

    public function readNotification(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        NotificationService::markRead($id);
        return Response::data(['success' => true, 'unread' => NotificationService::unreadCount()]);
    }

    public function readAllNotifications(Request $req, array $params): Response
    {
        $count = NotificationService::markAllRead();
        return Response::data(['success' => true, 'marked' => $count, 'unread' => 0]);
    }

    public function systemHealth(Request $req, array $params): Response
    {
        return Response::data(HealthService::details());
    }

    public function apiLogs(Request $req, array $params): Response
    {
        $p = $this->pagination($req, 25);
        $where = ['1 = 1'];
        $params = [];
        if ($req->queryBool('errors_only')) {
            $where[] = 'l.status_code >= 400';
        }
        $statusClass = $req->queryString('status_class');
        if ($statusClass === '2xx') {
            $where[] = 'l.status_code BETWEEN 200 AND 299';
        } elseif ($statusClass === '4xx') {
            $where[] = 'l.status_code BETWEEN 400 AND 499';
        } elseif ($statusClass === '5xx') {
            $where[] = 'l.status_code >= 500';
        }
        if (($appId = $req->queryString('app_id')) !== null) {
            $app = AppService::findRaw($appId);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'l.application_id = ?';
            $params[] = $app['id'];
        }
        $method = $req->queryString('method');
        if ($method !== null && $method !== '') {
            $where[] = 'l.method = ?';
            $params[] = strtoupper(substr($method, 0, 10));
        }
        $pathQuery = $req->queryString('path');
        if ($pathQuery !== null) {
            $where[] = 'l.path LIKE ?';
            $params[] = '%' . AppService::escapeLike($pathQuery) . '%';
        }
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM api_logs l WHERE {$whereSql}", $params);
        $offset = ($p['page'] - 1) * $p['per_page'];
        $rows = Database::fetchAll(
            "SELECT l.id, l.request_id, l.method, l.path, l.status_code, l.duration_ms, l.error_code, l.created_at, l.ip_hash,
                    l.application_id, a.app_id, a.name AS app_name, o.name AS owner_name
             FROM api_logs l
             LEFT JOIN applications a ON a.id = l.application_id
             LEFT JOIN owners o ON o.id = l.owner_id
             WHERE {$whereSql} ORDER BY l.id DESC LIMIT {$p['per_page']} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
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
            'actor' => $r['app_id'] ? ($r['app_name'] ?? $r['app_id']) : ($r['owner_name'] ?? 'Public'),
        ], $rows);
        return $this->paginated($items, $total, $p['page'], $p['per_page']);
    }

    public function auditLogs(Request $req, array $params): Response
    {
        $p = $this->pagination($req, 25);
        $where = ['1 = 1'];
        $params = [];
        $actorType = $req->queryString('actor_type');
        if ($actorType !== null && in_array($actorType, ['owner', 'application', 'system'], true)) {
            $where[] = 'actor_type = ?';
            $params[] = $actorType;
        }
        $action = $req->queryString('action');
        if ($action !== null) {
            $where[] = 'action LIKE ?';
            $params[] = '%' . AppService::escapeLike($action) . '%';
        }
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM audit_logs WHERE {$whereSql}", $params);
        $offset = ($p['page'] - 1) * $p['per_page'];
        $rows = Database::fetchAll(
            "SELECT id, actor_type, actor_id, action, entity_type, entity_id, metadata, created_at
             FROM audit_logs WHERE {$whereSql} ORDER BY id DESC LIMIT {$p['per_page']} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'actor_type' => $r['actor_type'],
            'actor_id' => $r['actor_id'],
            'action' => $r['action'],
            'entity_type' => $r['entity_type'],
            'entity_id' => $r['entity_id'],
            'metadata' => $r['metadata'] !== null ? json_decode((string) $r['metadata'], true) : null,
            'created_at' => $r['created_at'],
        ], $rows);
        return $this->paginated($items, $total, $p['page'], $p['per_page']);
    }

    public function errorReports(Request $req, array $params): Response
    {
        $p = $this->pagination($req, 25);
        $where = ['1 = 1'];
        $params = [];
        if (($appId = $req->queryString('app_id')) !== null) {
            $app = AppService::findRaw($appId);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'e.application_id = ?';
            $params[] = $app['id'];
        }
        $status = $req->queryString('status');
        if ($status !== null && in_array($status, ['open', 'resolved', 'ignored'], true)) {
            $where[] = 'e.status = ?';
            $params[] = $status;
        }
        $whereSql = implode(' AND ', $where);
        $joins = 'FROM error_reports e JOIN applications a ON a.id = e.application_id LEFT JOIN installations i ON i.id = e.installation_id';
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $offset = ($p['page'] - 1) * $p['per_page'];
        $rows = Database::fetchAll(
            "SELECT e.*, a.app_id, a.name AS app_name, a.icon_path, i.installation_uid, i.external_user_id
             {$joins} WHERE {$whereSql} ORDER BY e.received_at DESC, e.id DESC LIMIT {$p['per_page']} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'app_id' => $r['app_id'],
            'app_name' => $r['app_name'],
            'icon_url' => AppService::iconUrl($r),
            'installation_uid' => $r['installation_uid'],
            'external_user_id' => $r['external_user_id'],
            'message' => $r['message'],
            'stack_trace' => $r['stack_trace'],
            'context' => $r['context'] !== null ? json_decode((string) $r['context'], true) : null,
            'sdk_version' => $r['sdk_version'],
            'app_version' => $r['app_version'],
            'occurred_at' => $r['occurred_at'],
            'received_at' => $r['received_at'],
            'status' => $r['status'],
        ], $rows);
        return $this->paginated($items, $total, $p['page'], $p['per_page']);
    }

    public function updateErrorReport(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $status = $req->input('status');
        if (!in_array($status, ['open', 'resolved', 'ignored'], true)) {
            throw ApiException::validation(['status' => ['Status must be open, resolved or ignored.']]);
        }
        $row = Database::fetch('SELECT id, application_id FROM error_reports WHERE id = ?', [$id]);
        if (!$row) {
            throw ApiException::notFound('Error report not found.', 'error_not_found');
        }
        Database::execute(
            'UPDATE error_reports SET status = ?, resolved_at = IF(? = "open", NULL, UTC_TIMESTAMP()) WHERE id = ?',
            [$status, $status, $id]
        );
        AuditService::owner($this->ownerId($req), 'error_report.' . $status, 'error_report', (string) $id, ['application_id' => (int) $row['application_id']], $req->ipHash());
        return Response::data(['id' => $id, 'status' => $status]);
    }

    public function getSettings(Request $req, array $params): Response
    {
        return Response::data([
            'settings' => Settings::all(),
            'owner' => $req->owner,
            'system' => [
                'api_base_url' => AppService::apiBaseUrl(),
                'public_url' => AppService::publicBaseUrl(),
                'sdk_version' => AppService::currentSdkVersion(),
                'environment' => Env::get('ARION_ENV', 'production'),
                'php_version' => PHP_VERSION,
                'platform_version' => '1.0.0',
            ],
        ]);
    }

    public function updateSettings(Request $req, array $params): Response
    {
        $body = $req->body();
        $allowedGroups = ['general', 'branding', 'api', 'retention', 'backup', 'security', 'notifications', 'identity', 'gamification'];
        $validatedGroups = [];
        $errors = [];
        foreach ($body as $group => $values) {
            if (!in_array($group, $allowedGroups, true)) {
                $errors[$group][] = 'Unknown settings group.';
                continue;
            }
            if (!is_array($values)) {
                $errors[$group][] = 'Settings group must be an object.';
                continue;
            }
            $clean = $this->validateSettingsGroup($group, $values, $errors);
            if ($clean !== []) {
                $validatedGroups[$group] = $clean;
            }
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
        if ($validatedGroups === []) {
            throw ApiException::validation(['settings' => ['No settings were provided.']]);
        }
        foreach ($validatedGroups as $group => $values) {
            Settings::setGroup($group, $values);
        }
        AuditService::owner($this->ownerId($req), 'settings.updated', 'settings', null, ['groups' => array_keys($validatedGroups)], $req->ipHash());
        return Response::data(['settings' => Settings::all()]);
    }

    /** @param array<string,mixed> $values @param array<string,array<int,string>> $errors */
    private function validateSettingsGroup(string $group, array $values, array &$errors): array
    {
        $schemas = [
            'general' => [
                'platform_name' => ['string', 1, 80],
                'default_language' => ['in', ['en', 'fa']],
                'timezone' => ['string', 1, 64],
            ],
            'branding' => [
                'default_variant' => ['in', ['full', 'compact', 'logo', 'none']],
                'show_on_about' => ['bool'],
                'show_compact_footer' => ['bool'],
                'theme' => ['in', ['auto', 'dark', 'light']],
            ],
            'api' => [
                'default_rate_limit_per_minute' => ['int', 10, 10000],
                'event_batch_size' => ['int', 1, 500],
                'max_payload_kb' => ['int', 16, 1024],
                'admin_rate_limit_per_minute' => ['int', 60, 10000],
            ],
            'retention' => [
                'events_days' => ['int', 1, 3650],
                'records_days' => ['int', 1, 3650],
                'error_reports_days' => ['int', 1, 3650],
                'api_logs_days' => ['int', 1, 3650],
                'audit_logs_days' => ['int', 1, 3650],
                'ad_stats_days' => ['int', 1, 3650],
            ],
            'backup' => [
                'enabled' => ['bool'],
                'schedule' => ['in', ['daily']],
                'time' => ['time'],
                'keep' => ['int', 1, 365],
            ],
            'security' => [
                'session_lifetime_hours' => ['int', 1, 720],
                'login_max_attempts' => ['int', 3, 20],
                'login_window_minutes' => ['int', 1, 1440],
            ],
            'notifications' => [
                'on_new_app' => ['bool'],
                'on_sdk_connect' => ['bool'],
                'on_key_rotated' => ['bool'],
                'on_new_error' => ['bool'],
                'on_backup' => ['bool'],
                'on_new_user' => ['bool'],
                'on_new_ticket' => ['bool'],
            ],
            'identity' => [
                'allow_registration' => ['bool'],
                'otp_delivery_mode' => ['in', ['sms', 'onscreen']],
                'otp_debug_autofill' => ['bool'],
                'otp_ttl_minutes' => ['int', 2, 30],
                'otp_resend_seconds' => ['int', 15, 600],
                'otp_max_per_hour' => ['int', 1, 30],
                'otp_max_attempts' => ['int', 3, 10],
                'user_session_hours' => ['int', 1, 8760],
                'deletion_grace_days' => ['int', 1, 90],
                'password_min_length' => ['int', 8, 64],
            ],
            'gamification' => [
                'leaderboard_enabled' => ['bool'],
                'require_opt_in' => ['bool'],
                'snapshot_hour_utc' => ['int', 0, 23],
            ],
        ];
        $clean = [];
        foreach ($values as $key => $value) {
            if (!isset($schemas[$group][$key])) {
                $errors["{$group}.{$key}"][] = 'Unknown setting.';
                continue;
            }
            $rule = $schemas[$group][$key];
            switch ($rule[0]) {
                case 'bool':
                    if (!is_bool($value)) {
                        $errors["{$group}.{$key}"][] = 'Must be a boolean.';
                    } else {
                        $clean[$key] = $value;
                    }
                    break;
                case 'int':
                    if (is_bool($value) || !is_int($value) || $value < $rule[1] || $value > $rule[2]) {
                        $errors["{$group}.{$key}"][] = "Must be an integer between {$rule[1]} and {$rule[2]}.";
                    } else {
                        $clean[$key] = $value;
                    }
                    break;
                case 'in':
                    if (!is_string($value) || !in_array($value, $rule[1], true)) {
                        $errors["{$group}.{$key}"][] = 'Must be one of: ' . implode(', ', $rule[1]) . '.';
                    } else {
                        $clean[$key] = $value;
                    }
                    break;
                case 'time':
                    if (!is_string($value) || !preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $value)) {
                        $errors["{$group}.{$key}"][] = 'Must be a time in HH:MM (UTC) format.';
                    } else {
                        $clean[$key] = $value;
                    }
                    break;
                case 'string':
                    if (!is_string($value) || mb_strlen(trim($value)) < $rule[1] || mb_strlen($value) > $rule[2]) {
                        $errors["{$group}.{$key}"][] = "Must be a string between {$rule[1]} and {$rule[2]} characters.";
                    } else {
                        $clean[$key] = trim($value);
                    }
                    break;
            }
        }
        return $clean;
    }

    public function docsList(Request $req, array $params): Response
    {
        return Response::data(['items' => DocsService::list()]);
    }

    public function docsShow(Request $req, array $params): Response
    {
        return Response::data(DocsService::get((string) ($params['slug'] ?? '')));
    }

    public function backups(Request $req, array $params): Response
    {
        return Response::data([
            'items' => BackupService::list(),
            'settings' => Settings::get('backup'),
            'backups_bytes' => BackupService::directorySize(BackupService::dir()),
        ]);
    }

    public function createBackup(Request $req, array $params): Response
    {
        $backup = BackupService::create('manual', $this->ownerId($req));
        return Response::data($backup, null, 201);
    }

    public function downloadBackup(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $backup = BackupService::find($id);
        if ($backup['status'] !== 'completed') {
            throw ApiException::notFound('Backup is not available for download.', 'backup_not_ready');
        }
        $path = BackupService::filePath($backup);
        $response = Response::file($path, 'application/gzip', basename((string) $backup['filename']));
        $response->headers['Cache-Control'] = 'no-store';
        AuditService::owner($this->ownerId($req), 'backup.downloaded', 'backup', (string) $id, [], $req->ipHash());
        return $response;
    }

    public function deleteBackup(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $backup = BackupService::find($id);
        if ($backup['status'] === 'running') {
            throw ApiException::conflict('A running backup cannot be deleted.', 'backup_running');
        }
        $path = BackupService::dir() . '/' . basename((string) $backup['filename']);
        if (is_file($path)) {
            @unlink($path);
        }
        Database::execute('DELETE FROM backups WHERE id = ?', [$id]);
        AuditService::owner($this->ownerId($req), 'backup.deleted', 'backup', (string) $id, [], $req->ipHash());
        return Response::data(['success' => true]);
    }

    /** Cron endpoint for shared hosting: GET /api/v1/cron/run?key=CRON_KEY */
    public function cronRun(Request $req, array $params): Response
    {
        $expected = (string) Env::get('ARION_CRON_KEY', '');
        $provided = (string) $req->queryString('key', '');
        if ($expected === '' || $provided === '' || !hash_equals($expected, $provided)) {
            throw ApiException::forbidden('Invalid cron key.', 'invalid_cron_key');
        }
        $results = JobService::tick();
        return Response::data(['executed_at' => gmdate('c'), 'jobs' => $results]);
    }
}
