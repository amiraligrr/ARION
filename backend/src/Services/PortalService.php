<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;

/**
 * Aggregations for the ARION User Portal (personal data only; scoped to the authenticated ARION account).
 */
final class PortalService
{
    private static function appPublic(?array $row): ?array
    {
        if (!$row || empty($row['app_public_id'])) {
            return null;
        }
        return [
            'app_id' => $row['app_public_id'],
            'name' => $row['app_name'],
            'icon_url' => AppService::iconUrl(['app_id' => $row['app_public_id'], 'icon_path' => $row['app_icon_path'] ?? null]),
        ];
    }

    public static function overview(array $user): array
    {
        $userId = (int) $user['id'];
        $connected = self::connectedApps($user);
        $sessionsRow = Database::fetch(
            'SELECT COUNT(*) AS sessions, SUM(s.duration_seconds) AS usage_seconds, SUM(s.duration_seconds IS NOT NULL) AS timed_sessions
             FROM sessions s JOIN installations i ON i.id = s.installation_id WHERE i.arion_user_id = ?',
            [$userId]
        );
        $eventsCount = (int) Database::value('SELECT COUNT(*) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id = ?', [$userId]);
        $activeDays = (int) Database::value('SELECT COUNT(DISTINCT DATE(e.occurred_at)) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id = ?', [$userId]);
        $hasUsage = (int) ($sessionsRow['timed_sessions'] ?? 0) > 0;
        $achievements = GamificationService::userAchievements($user);
        $unlocked = count(array_filter($achievements, fn (array $a) => $a['unlocked']));
        $openTickets = (int) Database::value("SELECT COUNT(*) FROM support_tickets WHERE user_id = ? AND status IN ('open','answered','pending')", [$userId]);
        $totalTickets = (int) Database::value('SELECT COUNT(*) FROM support_tickets WHERE user_id = ?', [$userId]);
        $recentEvents = Database::fetchAll(
            'SELECT e.id, e.name, e.occurred_at, e.properties, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path
             FROM events e JOIN installations i ON i.id = e.installation_id JOIN applications a ON a.id = e.application_id
             WHERE i.arion_user_id = ? ORDER BY e.occurred_at DESC, e.id DESC LIMIT 12',
            [$userId]
        );
        $recentSessions = Database::fetchAll(
            'SELECT s.id, s.started_at, s.ended_at, s.duration_seconds, s.events_count, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path
             FROM sessions s JOIN installations i ON i.id = s.installation_id JOIN applications a ON a.id = s.application_id
             WHERE i.arion_user_id = ? ORDER BY s.started_at DESC LIMIT 6',
            [$userId]
        );
        $recentTickets = Database::fetchAll('SELECT id, ticket_no, subject, status, priority, updated_at FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5', [$userId]);
        $perApp = self::perAppUsage($userId, null);
        return [
            'user' => IdentityService::serialize($user, true),
            'stats' => [
                'connected_apps' => count($connected),
                'usage_seconds' => $hasUsage ? (int) round((float) ($sessionsRow['usage_seconds'] ?? 0)) : null,
                'has_usage_data' => $hasUsage,
                'sessions' => (int) ($sessionsRow['sessions'] ?? 0),
                'events' => $eventsCount,
                'active_days' => $activeDays,
                'points' => (int) $user['points_balance'],
                'achievements_unlocked' => $unlocked,
                'achievements_total' => count($achievements),
                'open_tickets' => $openTickets,
                'total_tickets' => $totalTickets,
            ],
            'connected_apps' => array_slice($connected, 0, 6),
            'usage_by_app' => array_slice($perApp, 0, 6),
            'recent_activity' => array_map(fn (array $e) => [
                'id' => (int) $e['id'],
                'name' => $e['name'],
                'occurred_at' => $e['occurred_at'],
                'properties' => $e['properties'] !== null ? json_decode((string) $e['properties'], true) : null,
                'application' => self::appPublic($e),
            ], $recentEvents),
            'recent_sessions' => array_map(fn (array $s) => [
                'id' => (int) $s['id'],
                'started_at' => $s['started_at'],
                'ended_at' => $s['ended_at'],
                'duration_seconds' => $s['duration_seconds'] !== null ? (int) $s['duration_seconds'] : null,
                'events_count' => (int) $s['events_count'],
                'application' => self::appPublic($s),
            ], $recentSessions),
            'recent_tickets' => array_map(fn (array $t) => [
                'id' => (int) $t['id'], 'ticket_no' => $t['ticket_no'], 'subject' => $t['subject'], 'status' => $t['status'], 'priority' => $t['priority'], 'updated_at' => $t['updated_at'],
            ], $recentTickets),
        ];
    }

    /** @return array<int,array<string,mixed>> connected applications with permissions and per-user usage */
    public static function connectedApps(array $user): array
    {
        $userId = (int) $user['id'];
        $rows = Database::fetchAll(
            "SELECT c.*, a.app_id AS app_public_id, a.name AS app_name, a.package_name, a.icon_path AS app_icon_path, a.category, a.current_version, a.myket_url, a.bazaar_url, a.website_url,
                    oc.client_id, uc.scopes AS consent_scopes, uc.granted_at, uc.updated_at AS consent_updated_at
             FROM user_app_connections c
             JOIN applications a ON a.id = c.application_id
             JOIN oauth_clients oc ON oc.id = c.client_db_id
             LEFT JOIN user_consents uc ON uc.user_id = c.user_id AND uc.application_id = c.application_id AND uc.revoked_at IS NULL
             WHERE c.user_id = ? AND c.status = 'connected' ORDER BY c.last_connected_at DESC",
            [$userId]
        );
        $usage = [];
        foreach (Database::fetchAll(
            'SELECT s.application_id, COUNT(*) sessions, SUM(s.duration_seconds) usage_seconds, SUM(s.duration_seconds IS NOT NULL) timed_sessions, MAX(s.started_at) last_session
             FROM sessions s JOIN installations i ON i.id = s.installation_id WHERE i.arion_user_id = ? GROUP BY s.application_id',
            [$userId]
        ) as $u) {
            $usage[(int) $u['application_id']] = $u;
        }
        $events = [];
        foreach (Database::fetchAll(
            'SELECT e.application_id, COUNT(*) c, MAX(e.occurred_at) last_event FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id = ? GROUP BY e.application_id',
            [$userId]
        ) as $e) {
            $events[(int) $e['application_id']] = $e;
        }
        $ach = [];
        foreach (Database::fetchAll('SELECT application_id, COUNT(*) c FROM user_achievements WHERE user_id = ? AND application_id IS NOT NULL GROUP BY application_id', [$userId]) as $a) {
            $ach[(int) $a['application_id']] = (int) $a['c'];
        }
        $items = [];
        foreach ($rows as $r) {
            $appId = (int) $r['application_id'];
            $u = $usage[$appId] ?? null;
            $e = $events[$appId] ?? null;
            $scopes = $r['consent_scopes'] !== null ? (json_decode((string) $r['consent_scopes'], true) ?: []) : (json_decode((string) ($r['scopes'] ?? '[]'), true) ?: []);
            $items[] = [
                'app_id' => $r['app_public_id'],
                'name' => $r['app_name'],
                'package_name' => $r['package_name'],
                'icon_url' => AppService::iconUrl(['app_id' => $r['app_public_id'], 'icon_path' => $r['app_icon_path']]),
                'category' => $r['category'],
                'current_version' => $r['current_version'],
                'client_id' => $r['client_id'],
                'status' => 'connected',
                'connected_at' => $r['first_connected_at'],
                'last_activity_at' => $e['last_event'] ?? ($u['last_session'] ?? $r['last_connected_at']),
                'last_connected_at' => $r['last_connected_at'],
                'usage' => [
                    'has_usage_data' => $u !== null && (int) $u['timed_sessions'] > 0,
                    'usage_seconds' => ($u !== null && (int) $u['timed_sessions'] > 0) ? (int) round((float) $u['usage_seconds']) : null,
                    'sessions' => (int) ($u['sessions'] ?? 0),
                    'events' => (int) ($e['c'] ?? 0),
                    'achievements' => $ach[$appId] ?? 0,
                ],
                'permissions' => array_map(fn (string $s) => [
                    'scope' => $s,
                    'label' => OAuthService::SCOPES[$s]['label'] ?? $s,
                    'description' => OAuthService::SCOPES[$s]['description'] ?? '',
                ], $scopes),
                'granted_at' => $r['granted_at'],
                'links' => ['myket_url' => $r['myket_url'], 'bazaar_url' => $r['bazaar_url'], 'website_url' => $r['website_url']],
            ];
        }
        return $items;
    }

    private static function perAppUsage(int $userId, ?string $fromDate): array
    {
        $params = [$userId];
        $dateSql = '';
        if ($fromDate !== null) {
            $dateSql = ' AND s.started_at >= ?';
            $params[] = $fromDate . ' 00:00:00';
        }
        $sessions = Database::fetchAll(
            "SELECT s.application_id, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path,
                    COUNT(*) sessions, SUM(s.duration_seconds) usage_seconds, SUM(s.duration_seconds IS NOT NULL) timed_sessions, MAX(s.started_at) last_activity
             FROM sessions s JOIN installations i ON i.id = s.installation_id JOIN applications a ON a.id = s.application_id
             WHERE i.arion_user_id = ?{$dateSql} GROUP BY s.application_id, a.app_id, a.name, a.icon_path",
            $params
        );
        $eventParams = [$userId];
        $eventDate = '';
        if ($fromDate !== null) {
            $eventDate = ' AND e.occurred_at >= ?';
            $eventParams[] = $fromDate . ' 00:00:00';
        }
        $events = [];
        foreach (Database::fetchAll(
            "SELECT e.application_id, COUNT(*) c, MAX(e.occurred_at) last_event FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id = ?{$eventDate} GROUP BY e.application_id",
            $eventParams
        ) as $e) {
            $events[(int) $e['application_id']] = $e;
        }
        $map = [];
        foreach ($sessions as $s) {
            $appId = (int) $s['application_id'];
            $e = $events[$appId] ?? null;
            $map[$appId] = [
                'app_id' => $s['app_public_id'],
                'name' => $s['app_name'],
                'icon_url' => AppService::iconUrl(['app_id' => $s['app_public_id'], 'icon_path' => $s['app_icon_path']]),
                'has_usage_data' => (int) $s['timed_sessions'] > 0,
                'usage_seconds' => (int) $s['timed_sessions'] > 0 ? (int) round((float) $s['usage_seconds']) : null,
                'sessions' => (int) $s['sessions'],
                'events' => (int) ($e['c'] ?? 0),
                'last_activity_at' => $e['last_event'] ?? $s['last_activity'],
            ];
            unset($events[$appId]);
        }
        foreach ($events as $appId => $e) {
            $app = Database::fetch('SELECT app_id, name, icon_path FROM applications WHERE id = ?', [$appId]);
            if ($app) {
                $map[$appId] = [
                    'app_id' => $app['app_id'], 'name' => $app['name'], 'icon_url' => AppService::iconUrl($app),
                    'has_usage_data' => false, 'usage_seconds' => null, 'sessions' => 0, 'events' => (int) $e['c'], 'last_activity_at' => $e['last_event'],
                ];
            }
        }
        $list = array_values($map);
        usort($list, fn (array $a, array $b) => ($b['events'] + $b['sessions']) <=> ($a['events'] + $a['sessions']));
        return $list;
    }

    public static function activity(array $user, int $days = 30): array
    {
        $userId = (int) $user['id'];
        $days = max(1, min(180, $days));
        $fromDate = gmdate('Y-m-d', time() - ($days - 1) * 86400);
        $toDate = gmdate('Y-m-d');
        $fromDt = $fromDate . ' 00:00:00';
        $toEx = gmdate('Y-m-d', time() + 86400) . ' 00:00:00';

        $sessionDaily = Database::fetchAll(
            'SELECT DATE(s.started_at) d, COUNT(*) sessions, SUM(s.duration_seconds) usage_seconds, SUM(s.duration_seconds IS NOT NULL) timed_sessions
             FROM sessions s JOIN installations i ON i.id = s.installation_id
             WHERE i.arion_user_id = ? AND s.started_at >= ? AND s.started_at < ? GROUP BY DATE(s.started_at)',
            [$userId, $fromDt, $toEx]
        );
        $eventDaily = Database::fetchAll(
            'SELECT DATE(e.occurred_at) d, COUNT(*) c FROM events e JOIN installations i ON i.id = e.installation_id
             WHERE i.arion_user_id = ? AND e.occurred_at >= ? AND e.occurred_at < ? GROUP BY DATE(e.occurred_at)',
            [$userId, $fromDt, $toEx]
        );
        $sMap = [];
        foreach ($sessionDaily as $r) {
            $sMap[$r['d']] = $r;
        }
        $eMap = [];
        foreach ($eventDaily as $r) {
            $eMap[$r['d']] = (int) $r['c'];
        }
        $daily = [];
        $totalUsage = 0;
        $hasAnyUsage = false;
        $totalSessions = 0;
        $totalEvents = 0;
        $activeDays = 0;
        $weekBuckets = ['current' => ['usage_seconds' => 0, 'sessions' => 0, 'events' => 0, 'has_usage_data' => false], 'previous' => ['usage_seconds' => 0, 'sessions' => 0, 'events' => 0, 'has_usage_data' => false]];
        $weekStart = gmdate('Y-m-d', time() - ((int) gmdate('N') - 1) * 86400);
        $prevWeekStart = gmdate('Y-m-d', strtotime($weekStart . ' UTC') - 7 * 86400);
        for ($i = $days - 1; $i >= 0; $i--) {
            $date = gmdate('Y-m-d', time() - $i * 86400);
            $s = $sMap[$date] ?? null;
            $ev = $eMap[$date] ?? 0;
            $hasData = $s !== null && (int) $s['timed_sessions'] > 0;
            $usage = $hasData ? (int) round((float) $s['usage_seconds']) : null;
            $ses = (int) ($s['sessions'] ?? 0);
            $daily[] = ['date' => $date, 'usage_seconds' => $usage, 'sessions' => $ses, 'events' => $ev];
            if ($hasData) {
                $hasAnyUsage = true;
                $totalUsage += (int) $usage;
            }
            $totalSessions += $ses;
            $totalEvents += $ev;
            if ($ses > 0 || $ev > 0) {
                $activeDays++;
            }
            $bucket = $date >= $weekStart ? 'current' : ($date >= $prevWeekStart ? 'previous' : null);
            if ($bucket !== null) {
                $weekBuckets[$bucket]['sessions'] += $ses;
                $weekBuckets[$bucket]['events'] += $ev;
                if ($hasData) {
                    $weekBuckets[$bucket]['usage_seconds'] += (int) $usage;
                    $weekBuckets[$bucket]['has_usage_data'] = true;
                }
            }
        }
        foreach ($weekBuckets as &$b) {
            if (!$b['has_usage_data']) {
                $b['usage_seconds'] = null;
            }
        }
        unset($b);
        $appUsage = self::perAppUsage($userId, $fromDate);
        $recentSessions = Database::fetchAll(
            'SELECT s.id, s.started_at, s.ended_at, s.duration_seconds, s.events_count, s.app_version, i.device_model, i.platform,
                    a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path
             FROM sessions s JOIN installations i ON i.id = s.installation_id JOIN applications a ON a.id = s.application_id
             WHERE i.arion_user_id = ? ORDER BY s.started_at DESC LIMIT 40',
            [$userId]
        );
        $recentEvents = Database::fetchAll(
            'SELECT e.id, e.name, e.occurred_at, e.properties, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path
             FROM events e JOIN installations i ON i.id = e.installation_id JOIN applications a ON a.id = e.application_id
             WHERE i.arion_user_id = ? ORDER BY e.occurred_at DESC, e.id DESC LIMIT 60',
            [$userId]
        );
        return [
            'range' => ['from' => $fromDate, 'to' => $toDate, 'days' => $days],
            'totals' => [
                'has_usage_data' => $hasAnyUsage,
                'usage_seconds' => $hasAnyUsage ? $totalUsage : null,
                'sessions' => $totalSessions,
                'events' => $totalEvents,
                'active_days' => $activeDays,
            ],
            'weekly' => $weekBuckets,
            'per_app' => $appUsage,
            'daily' => $daily,
            'recent_sessions' => array_map(fn (array $s) => [
                'id' => (int) $s['id'],
                'started_at' => $s['started_at'],
                'ended_at' => $s['ended_at'],
                'duration_seconds' => $s['duration_seconds'] !== null ? (int) $s['duration_seconds'] : null,
                'events_count' => (int) $s['events_count'],
                'app_version' => $s['app_version'],
                'device_model' => $s['device_model'],
                'platform' => $s['platform'],
                'application' => self::appPublic($s),
            ], $recentSessions),
            'recent_events' => array_map(fn (array $e) => [
                'id' => (int) $e['id'],
                'name' => $e['name'],
                'occurred_at' => $e['occurred_at'],
                'properties' => $e['properties'] !== null ? json_decode((string) $e['properties'], true) : null,
                'application' => self::appPublic($e),
            ], $recentEvents),
        ];
    }

    public static function disconnectApp(array $user, string $appPublicId, string $ipHash): void
    {
        $app = AppService::requireRaw($appPublicId);
        $conn = Database::fetch('SELECT id FROM user_app_connections WHERE user_id = ? AND application_id = ?', [$user['id'], $app['id']]);
        if (!$conn) {
            throw ApiException::notFound('This application is not connected to your ARION account.', 'connection_not_found');
        }
        OAuthService::disconnectUserApp((int) $user['id'], (int) $app['id'], $ipHash);
    }

    /** Public catalog for the landing page (no client key required; only published apps). */
    public static function publicApps(): array
    {
        $rows = Database::fetchAll(
            "SELECT * FROM applications WHERE status = 'active' AND catalog_listed = 1 AND release_status IN ('released','beta','coming_soon') ORDER BY sort_order ASC, name ASC"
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
        ], $rows);
    }
}
