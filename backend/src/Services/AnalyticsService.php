<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;

final class AnalyticsService
{
    /** Resolve an application identifier to its internal db id (null when not provided). */
    public static function resolveAppDbId(?string $appId): ?int
    {
        if ($appId === null || $appId === '') {
            return null;
        }
        $app = AppService::findRaw($appId);
        if (!$app) {
            throw ApiException::validation(['app_id' => ['Unknown application.']]);
        }
        return (int) $app['id'];
    }

    /** @return array{where:string,params:array} */
    private static function eventWhere(?int $appDbId, string $from, string $toExclusive, ?string $version, string $alias = 'e'): array
    {
        $where = ["{$alias}.occurred_at >= ?", "{$alias}.occurred_at < ?"];
        $params = [$from, $toExclusive];
        if ($appDbId !== null) {
            $where[] = "{$alias}.application_id = ?";
            $params[] = $appDbId;
        }
        if ($version !== null && $version !== '') {
            $where[] = "{$alias}.app_version = ?";
            $params[] = $version;
        }
        return ['where' => implode(' AND ', $where), 'params' => $params];
    }

    /** @return array{where:string,params:array} */
    private static function sessionWhere(?int $appDbId, string $from, string $toExclusive, ?string $version, string $alias = 's'): array
    {
        $where = ["{$alias}.started_at >= ?", "{$alias}.started_at < ?"];
        $params = [$from, $toExclusive];
        if ($appDbId !== null) {
            $where[] = "{$alias}.application_id = ?";
            $params[] = $appDbId;
        }
        if ($version !== null && $version !== '') {
            $where[] = "{$alias}.app_version = ?";
            $params[] = $version;
        }
        return ['where' => implode(' AND ', $where), 'params' => $params];
    }

    /** @return array{where:string,params:array} */
    private static function installWhere(?int $appDbId, string $from, string $toExclusive, ?string $version, string $alias = 'i'): array
    {
        $where = ["{$alias}.first_seen_at >= ?", "{$alias}.first_seen_at < ?"];
        $params = [$from, $toExclusive];
        if ($appDbId !== null) {
            $where[] = "{$alias}.application_id = ?";
            $params[] = $appDbId;
        }
        if ($version !== null && $version !== '') {
            $where[] = "{$alias}.first_app_version = ?";
            $params[] = $version;
        }
        return ['where' => implode(' AND ', $where), 'params' => $params];
    }

    public static function periodMetrics(?int $appDbId, string $from, string $toExclusive, ?string $version = null): array
    {
        $ew = self::eventWhere($appDbId, $from, $toExclusive, $version);
        $row = Database::fetch(
            "SELECT COUNT(*) AS events_total,
                    COUNT(DISTINCT e.installation_id) AS active_users,
                    COALESCE(SUM(e.name = 'app_open'), 0) AS app_opens
             FROM events e WHERE {$ew['where']}",
            $ew['params']
        );
        $sw = self::sessionWhere($appDbId, $from, $toExclusive, $version);
        $srow = Database::fetch(
            "SELECT COUNT(*) AS sessions,
                    AVG(s.duration_seconds) AS avg_duration,
                    COALESCE(SUM(s.duration_seconds), 0) AS total_duration
             FROM sessions s WHERE {$sw['where']}",
            $sw['params']
        );
        $iw = self::installWhere($appDbId, $from, $toExclusive, $version);
        $new = (int) Database::value("SELECT COUNT(*) FROM installations i WHERE {$iw['where']}", $iw['params']);

        return [
            'events_total' => (int) ($row['events_total'] ?? 0),
            'active_users' => (int) ($row['active_users'] ?? 0),
            'app_opens' => (int) ($row['app_opens'] ?? 0),
            'sessions' => (int) ($srow['sessions'] ?? 0),
            'avg_session_duration_seconds' => $srow['avg_duration'] !== null ? (int) round((float) $srow['avg_duration']) : 0,
            'total_session_duration_seconds' => (int) ($srow['total_duration'] ?? 0),
            'new_installations' => $new,
        ];
    }

    private static function identityMetrics(?int $appDbId, string $from, string $toExclusive, ?string $version = null): array
    {
        $ew = self::eventWhere($appDbId, $from, $toExclusive, $version);
        $auth = (int) Database::value(
            "SELECT COUNT(DISTINCT i.arion_user_id) FROM events e JOIN installations i ON i.id = e.installation_id WHERE {$ew['where']} AND i.arion_user_id IS NOT NULL",
            $ew['params']
        );
        $anon = (int) Database::value(
            "SELECT COUNT(DISTINCT e.installation_id) FROM events e LEFT JOIN installations i ON i.id = e.installation_id WHERE {$ew['where']} AND e.installation_id IS NOT NULL AND i.arion_user_id IS NULL",
            $ew['params']
        );
        return ['authenticated_users' => $auth, 'anonymous_users' => $anon, 'ecosystem_users' => $auth];
    }

    public static function series(?int $appDbId, string $from, string $to, ?string $version = null): array
    {
        $range = ['from' => $from, 'to' => $to, 'to_exclusive' => (new \DateTimeImmutable($to, new \DateTimeZone('UTC')))->modify('+1 day')->format('Y-m-d') . ' 00:00:00'];
        $fromDt = $from . ' 00:00:00';
        $toEx = $range['to_exclusive'];

        $ew = self::eventWhere($appDbId, $fromDt, $toEx, $version);
        $events = Database::fetchAll(
            "SELECT DATE(e.occurred_at) d, COUNT(*) c, COUNT(DISTINCT e.installation_id) users, COALESCE(SUM(e.name = 'app_open'), 0) opens
             FROM events e WHERE {$ew['where']} GROUP BY DATE(e.occurred_at)",
            $ew['params']
        );
        $sw = self::sessionWhere($appDbId, $fromDt, $toEx, $version);
        $sessions = Database::fetchAll(
            "SELECT DATE(s.started_at) d, COUNT(*) c, AVG(s.duration_seconds) avg_dur
             FROM sessions s WHERE {$sw['where']} GROUP BY DATE(s.started_at)",
            $sw['params']
        );
        $iw = self::installWhere($appDbId, $fromDt, $toEx, $version);
        $installs = Database::fetchAll(
            "SELECT DATE(i.first_seen_at) d, COUNT(*) c FROM installations i WHERE {$iw['where']} GROUP BY DATE(i.first_seen_at)",
            $iw['params']
        );
        $evMap = [];
        foreach ($events as $r) {
            $evMap[$r['d']] = $r;
        }
        $seMap = [];
        foreach ($sessions as $r) {
            $seMap[$r['d']] = $r;
        }
        $inMap = [];
        foreach ($installs as $r) {
            $inMap[$r['d']] = $r;
        }
        $ewAuth = self::eventWhere($appDbId, $fromDt, $toEx, $version);
        $authRows = Database::fetchAll(
            "SELECT DATE(e.occurred_at) d, COUNT(DISTINCT i.arion_user_id) c FROM events e JOIN installations i ON i.id = e.installation_id
             WHERE {$ewAuth['where']} AND i.arion_user_id IS NOT NULL GROUP BY DATE(e.occurred_at)",
            $ewAuth['params']
        );
        $authMap = array_column($authRows, 'c', 'd');
        $out = [];
        foreach (AdService::dateList($from, $to) as $date) {
            $ev = $evMap[$date] ?? null;
            $se = $seMap[$date] ?? null;
            $out[] = [
                'date' => $date,
                'events' => (int) ($ev['c'] ?? 0),
                'active_users' => (int) ($ev['users'] ?? 0),
                'authenticated_users' => (int) ($authMap[$date] ?? 0),
                'app_opens' => (int) ($ev['opens'] ?? 0),
                'sessions' => (int) ($se['c'] ?? 0),
                'avg_session_duration_seconds' => isset($se['avg_dur']) && $se['avg_dur'] !== null ? (int) round((float) $se['avg_dur']) : 0,
                'new_installations' => (int) ($inMap[$date]['c'] ?? 0),
            ];
        }
        return $out;
    }

    /**
     * D1/D7/D30 retention: percentage of new installations (eligible cohort) that recorded at least one
     * event on calendar day N after installation (UTC).
     */
    public static function retentionCohorts(?int $appDbId, string $from, string $to, ?string $version = null, bool $aggregateOnly = false): array
    {
        $installFilter = '1 = 1';
        $installParams = [];
        if ($appDbId !== null) {
            $installFilter .= ' AND i.application_id = ?';
            $installParams[] = $appDbId;
        }
        if ($version !== null && $version !== '') {
            $installFilter .= ' AND (i.first_app_version = ? OR i.app_version = ?)';
            $installParams[] = $version;
            $installParams[] = $version;
        }

        $cohortFrom = $from;
        $cohortTo = $to;
        if (!$aggregateOnly) {
            $maxDate = (new \DateTimeImmutable($to, new \DateTimeZone('UTC')))->modify('-29 days');
            $minDate = new \DateTimeImmutable($from, new \DateTimeZone('UTC'));
            $cohortFrom = ($maxDate > $minDate ? $maxDate : $minDate)->format('Y-m-d');
        }

        $sql = "SELECT DATE(i.first_seen_at) AS cohort_date, COUNT(*) AS users,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 1 DAY)) AS eligible_1,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 1 DAY) AND EXISTS (
                        SELECT 1 FROM events e WHERE e.installation_id = i.id
                          AND e.occurred_at >= DATE_ADD(DATE(i.first_seen_at), INTERVAL 1 DAY)
                          AND e.occurred_at < DATE_ADD(DATE(i.first_seen_at), INTERVAL 2 DAY)
                    )) AS retained_1,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 7 DAY)) AS eligible_7,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 7 DAY) AND EXISTS (
                        SELECT 1 FROM events e WHERE e.installation_id = i.id
                          AND e.occurred_at >= DATE_ADD(DATE(i.first_seen_at), INTERVAL 7 DAY)
                          AND e.occurred_at < DATE_ADD(DATE(i.first_seen_at), INTERVAL 8 DAY)
                    )) AS retained_7,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 30 DAY)) AS eligible_30,
                    SUM(DATE(i.first_seen_at) <= DATE_SUB(?, INTERVAL 30 DAY) AND EXISTS (
                        SELECT 1 FROM events e WHERE e.installation_id = i.id
                          AND e.occurred_at >= DATE_ADD(DATE(i.first_seen_at), INTERVAL 30 DAY)
                          AND e.occurred_at < DATE_ADD(DATE(i.first_seen_at), INTERVAL 31 DAY)
                    )) AS retained_30
                FROM installations i
                WHERE {$installFilter} AND DATE(i.first_seen_at) BETWEEN ? AND ?
                GROUP BY DATE(i.first_seen_at) ORDER BY cohort_date ASC";
        $params = array_merge(
            [$to, $to, $to, $to, $to, $to],
            $installParams,
            [$cohortFrom, $cohortTo]
        );
        $rows = Database::fetchAll($sql, $params);
        $rate = function (int $retained, int $eligible): ?float {
            return $eligible > 0 ? round($retained / $eligible * 100, 1) : null;
        };
        $cohorts = [];
        $sumUsers = 0;
        $sum = ['e1' => 0, 'r1' => 0, 'e7' => 0, 'r7' => 0, 'e30' => 0, 'r30' => 0];
        foreach ($rows as $r) {
            $users = (int) $r['users'];
            $sumUsers += $users;
            foreach (['1', '7', '30'] as $d) {
                $sum['e' . $d] += (int) $r['eligible_' . $d];
                $sum['r' . $d] += (int) $r['retained_' . $d];
            }
            $cohorts[] = [
                'cohort_date' => $r['cohort_date'],
                'users' => $users,
                'd1' => $rate((int) $r['retained_1'], (int) $r['eligible_1']),
                'd7' => $rate((int) $r['retained_7'], (int) $r['eligible_7']),
                'd30' => $rate((int) $r['retained_30'], (int) $r['eligible_30']),
            ];
        }
        return [
            'cohort' => ['from' => $from, 'to' => $to, 'users' => $sumUsers],
            'rates' => [
                'd1' => $rate($sum['r1'], $sum['e1']),
                'd7' => $rate($sum['r7'], $sum['e7']),
                'd30' => $rate($sum['r30'], $sum['e30']),
            ],
            'cohorts' => $cohorts,
        ];
    }

    public static function analytics(array $filters): array
    {
        $range = AdService::resolveRange($filters['from'] ?? null, $filters['to'] ?? null, 7);
        $appDbId = self::resolveAppDbId($filters['app_id'] ?? null);
        $version = isset($filters['version']) && $filters['version'] !== '' ? (string) $filters['version'] : null;
        $eventName = isset($filters['event_name']) && $filters['event_name'] !== '' ? (string) $filters['event_name'] : null;
        if ($eventName !== null && !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $eventName)) {
            throw ApiException::validation(['event_name' => ['event_name has an invalid format.']]);
        }

        $fromDt = $range['from'] . ' 00:00:00';
        $toEx = $range['to_exclusive'];
        $days = count(AdService::dateList($range['from'], $range['to']));

        // Previous period of equal length.
        $prevTo = (new \DateTimeImmutable($range['from'], new \DateTimeZone('UTC')))->modify('-1 day')->format('Y-m-d');
        $prevFrom = (new \DateTimeImmutable($prevTo, new \DateTimeZone('UTC')))->modify('-' . ($days - 1) . ' days')->format('Y-m-d');
        $prevFromDt = $prevFrom . ' 00:00:00';
        $prevToEx = $range['from'] . ' 00:00:00';

        $current = self::periodMetrics($appDbId, $fromDt, $toEx, $version);
        $previous = self::periodMetrics($appDbId, $prevFromDt, $prevToEx, $version);
        $currentIdentity = self::identityMetrics($appDbId, $fromDt, $toEx, $version);
        $previousIdentity = self::identityMetrics($appDbId, $prevFromDt, $prevToEx, $version);
        $series = self::series($appDbId, $range['from'], $range['to'], $version);
        $dauAvg = 0.0;
        if ($series !== []) {
            $dauAvg = round(array_sum(array_column($series, 'active_users')) / count($series), 1);
        }

        $ew = self::eventWhere($appDbId, $fromDt, $toEx, $version);
        $mauFrom = (new \DateTimeImmutable($range['to'], new \DateTimeZone('UTC')))->modify('-29 days')->format('Y-m-d') . ' 00:00:00';
        $mauW = self::eventWhere($appDbId, $mauFrom, $toEx, $version);
        $mau = (int) Database::value("SELECT COUNT(DISTINCT e.installation_id) FROM events e WHERE {$mauW['where']}", $mauW['params']);

        $retention = self::retentionCohorts($appDbId, $range['from'], $range['to'], $version, false);

        // Event breakdown (optionally focused on one event type).
        $breakdownWhere = $ew['where'];
        $breakdownParams = $ew['params'];
        if ($eventName !== null) {
            $breakdownWhere .= ' AND e.name = ?';
            $breakdownParams[] = $eventName;
        }
        $breakdown = Database::fetchAll(
            "SELECT e.name, COUNT(*) AS count, COUNT(DISTINCT e.installation_id) AS unique_users
             FROM events e WHERE {$breakdownWhere} GROUP BY e.name ORDER BY count DESC, e.name ASC LIMIT 50",
            $breakdownParams
        );
        $eventBreakdown = array_map(fn (array $r) => [
            'name' => $r['name'],
            'count' => (int) $r['count'],
            'unique_users' => (int) $r['unique_users'],
        ], $breakdown);

        // Event focus block (daily series for selected event type).
        $eventFocus = null;
        if ($eventName !== null) {
            $fw = self::eventWhere($appDbId, $fromDt, $toEx, $version);
            $focusWhere = $fw['where'] . ' AND e.name = ?';
            $focusParams = array_merge($fw['params'], [$eventName]);
            $frow = Database::fetch(
                "SELECT COUNT(*) AS count, COUNT(DISTINCT e.installation_id) AS unique_users FROM events e WHERE {$focusWhere}",
                $focusParams
            );
            $dailyRows = Database::fetchAll(
                "SELECT DATE(e.occurred_at) d, COUNT(*) c, COUNT(DISTINCT e.installation_id) users FROM events e WHERE {$focusWhere} GROUP BY DATE(e.occurred_at)",
                $focusParams
            );
            $byDate = [];
            foreach ($dailyRows as $r) {
                $byDate[$r['d']] = $r;
            }
            $focusSeries = [];
            foreach (AdService::dateList($range['from'], $range['to']) as $date) {
                $focusSeries[] = ['date' => $date, 'count' => (int) ($byDate[$date]['c'] ?? 0), 'unique_users' => (int) ($byDate[$date]['users'] ?? 0)];
            }
            $eventFocus = [
                'name' => $eventName,
                'count' => (int) ($frow['count'] ?? 0),
                'unique_users' => (int) ($frow['unique_users'] ?? 0),
                'series' => $focusSeries,
            ];
        }

        // Feature usage (from feature_used events).
        $featureWhere = $ew['where'] . " AND e.name = 'feature_used'";
        $features = Database::fetchAll(
            "SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(e.properties, '$.feature')), JSON_UNQUOTE(JSON_EXTRACT(e.properties, '$.feature_name')), 'unspecified') AS feature,
                    COUNT(*) AS count, COUNT(DISTINCT e.installation_id) AS unique_users
             FROM events e WHERE {$featureWhere} GROUP BY feature ORDER BY count DESC LIMIT 20",
            $ew['params']
        );
        $featureUsage = array_map(fn (array $r) => [
            'feature' => $r['feature'],
            'count' => (int) $r['count'],
            'unique_users' => (int) $r['unique_users'],
        ], $features);

        // Version distribution.
        $versions = Database::fetchAll(
            "SELECT COALESCE(e.app_version, 'unknown') AS version, COUNT(*) AS events, COUNT(DISTINCT e.installation_id) AS users
             FROM events e WHERE {$ew['where']} GROUP BY COALESCE(e.app_version, 'unknown') ORDER BY events DESC LIMIT 20",
            $ew['params']
        );
        $versionDistribution = array_map(fn (array $r) => [
            'version' => $r['version'],
            'events' => (int) $r['events'],
            'users' => (int) $r['users'],
        ], $versions);

        // Application comparison (all applications for the selected range, independent of app filter).
        $apps = Database::fetchAll('SELECT id, app_id, name, icon_path FROM applications ORDER BY name');
        $evAll = Database::fetchAll(
            'SELECT application_id, COUNT(*) events, COUNT(DISTINCT installation_id) users FROM events WHERE occurred_at >= ? AND occurred_at < ? GROUP BY application_id',
            [$fromDt, $toEx]
        );
        $seAll = Database::fetchAll(
            'SELECT application_id, COUNT(*) sessions FROM sessions WHERE started_at >= ? AND started_at < ? GROUP BY application_id',
            [$fromDt, $toEx]
        );
        $inAll = Database::fetchAll(
            'SELECT application_id, COUNT(*) installs FROM installations WHERE first_seen_at >= ? AND first_seen_at < ? GROUP BY application_id',
            [$fromDt, $toEx]
        );
        $authAll = Database::fetchAll(
            'SELECT e.application_id, COUNT(DISTINCT i.arion_user_id) c FROM events e JOIN installations i ON i.id = e.installation_id
             WHERE e.occurred_at >= ? AND e.occurred_at < ? AND i.arion_user_id IS NOT NULL GROUP BY e.application_id',
            [$fromDt, $toEx]
        );
        $evMap = array_column($evAll, null, 'application_id');
        $seMap = array_column($seAll, null, 'application_id');
        $inMap = array_column($inAll, null, 'application_id');
        $authMap = array_column($authAll, 'c', 'application_id');
        $comparison = array_map(fn (array $a) => [
            'app_id' => $a['app_id'],
            'name' => $a['name'],
            'icon_url' => AppService::iconUrl($a),
            'events' => (int) ($evMap[$a['id']]['events'] ?? 0),
            'active_users' => (int) ($evMap[$a['id']]['users'] ?? 0),
            'authenticated_users' => (int) ($authMap[$a['id']] ?? 0),
            'sessions' => (int) ($seMap[$a['id']]['sessions'] ?? 0),
            'new_installations' => (int) ($inMap[$a['id']]['installs'] ?? 0),
        ], $apps);
        usort($comparison, fn (array $x, array $y) => $y['events'] <=> $x['events']);

        $delta = function (int|float $current, int|float $previous): ?float {
            if ($previous == 0) {
                return $current == 0 ? 0.0 : null;
            }
            return round(($current - $previous) / $previous * 100, 1);
        };

        $metrics = [
            'active_users' => $current['active_users'],
            'dau_avg' => $dauAvg,
            'mau' => $mau,
            'new_installations' => $current['new_installations'],
            'sessions' => $current['sessions'],
            'avg_session_duration_seconds' => $current['avg_session_duration_seconds'],
            'total_session_duration_seconds' => $current['total_session_duration_seconds'],
            'app_opens' => $current['app_opens'],
            'events_total' => $current['events_total'],
            'authenticated_users' => $currentIdentity['authenticated_users'],
            'anonymous_users' => $currentIdentity['anonymous_users'],
            'ecosystem_users' => $currentIdentity['ecosystem_users'],
            'retention' => $retention['rates'],
        ];
        $deltas = [
            'active_users' => $delta($current['active_users'], $previous['active_users']),
            'authenticated_users' => $delta($currentIdentity['authenticated_users'], $previousIdentity['authenticated_users']),
            'new_installations' => $delta($current['new_installations'], $previous['new_installations']),
            'sessions' => $delta($current['sessions'], $previous['sessions']),
            'avg_session_duration_seconds' => $delta($current['avg_session_duration_seconds'], $previous['avg_session_duration_seconds']),
            'app_opens' => $delta($current['app_opens'], $previous['app_opens']),
            'events_total' => $delta($current['events_total'], $previous['events_total']),
        ];

        return [
            'range' => [
                'from' => $range['from'],
                'to' => $range['to'],
                'days' => $days,
                'previous_from' => $prevFrom,
                'previous_to' => $prevTo,
            ],
            'filters' => ['app_id' => $appDbId, 'version' => $version, 'event_name' => $eventName],
            'metrics' => $metrics,
            'deltas' => $deltas,
            'previous' => array_merge($previous, $previousIdentity),
            'series' => $series,
            'event_breakdown' => $eventBreakdown,
            'event_focus' => $eventFocus,
            'feature_usage' => $featureUsage,
            'version_distribution' => $versionDistribution,
            'app_comparison' => $comparison,
            'retention' => $retention,
        ];
    }

    public static function locations(): array
    {
        return Database::fetchAll('SELECT DISTINCT app_version FROM events WHERE app_version IS NOT NULL ORDER BY app_version DESC LIMIT 50');
    }

    public static function versions(?int $appDbId): array
    {
        $sql = 'SELECT DISTINCT version FROM application_versions';
        $params = [];
        if ($appDbId !== null) {
            $sql .= ' WHERE application_id = ?';
            $params[] = $appDbId;
        }
        $rows = Database::fetchAll($sql . ' ORDER BY version DESC LIMIT 100', $params);
        $versions = array_map(fn (array $r) => $r['version'], $rows);
        $ew = $appDbId !== null
            ? Database::fetchAll('SELECT DISTINCT app_version AS version FROM events WHERE application_id = ? AND app_version IS NOT NULL ORDER BY app_version DESC LIMIT 100', [$appDbId])
            : Database::fetchAll('SELECT DISTINCT app_version AS version FROM events WHERE app_version IS NOT NULL ORDER BY app_version DESC LIMIT 100');
        foreach ($ew as $r) {
            if (!in_array($r['version'], $versions, true)) {
                $versions[] = $r['version'];
            }
        }
        return array_values($versions);
    }

    public static function eventsList(array $filters): array
    {
        $range = AdService::resolveRange($filters['from'] ?? null, $filters['to'] ?? null, 7);
        $appDbId = self::resolveAppDbId($filters['app_id'] ?? null);
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $where = ['e.occurred_at >= ?', 'e.occurred_at < ?'];
        $params = [$range['from'] . ' 00:00:00', $range['to_exclusive']];
        if ($appDbId !== null) {
            $where[] = 'e.application_id = ?';
            $params[] = $appDbId;
        }
        if (!empty($filters['name'])) {
            $where[] = 'e.name = ?';
            $params[] = (string) $filters['name'];
        }
        if (!empty($filters['version'])) {
            $where[] = 'e.app_version = ?';
            $params[] = (string) $filters['version'];
        }
        if (!empty($filters['installation_id'])) {
            $where[] = 'i.installation_uid = ?';
            $params[] = (string) $filters['installation_id'];
        }
        if (!empty($filters['session_uid'])) {
            $where[] = 's.session_uid = ?';
            $params[] = (string) $filters['session_uid'];
        }
        if (!empty($filters['search'])) {
            $like = '%' . AppService::escapeLike(trim((string) $filters['search'])) . '%';
            $where[] = '(e.name LIKE ? OR i.installation_uid LIKE ? OR i.external_user_id LIKE ?)';
            array_push($params, $like, $like, $like);
        }
        $whereSql = implode(' AND ', $where);
        $joins = 'FROM events e
                  JOIN applications a ON a.id = e.application_id
                  LEFT JOIN installations i ON i.id = e.installation_id
                  LEFT JOIN sessions s ON s.id = e.session_id';
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT e.id, e.name, e.occurred_at, e.received_at, e.app_version, e.sdk_version, e.platform, e.properties,
                    e.application_id, a.app_id, a.name AS app_name, a.icon_path,
                    i.installation_uid, i.external_user_id, s.session_uid
             {$joins} WHERE {$whereSql}
             ORDER BY e.occurred_at DESC, e.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => self::formatEvent($r), $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage, 'range' => ['from' => $range['from'], 'to' => $range['to']]];
    }

    private static function formatEvent(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'name' => $r['name'],
            'occurred_at' => $r['occurred_at'],
            'received_at' => $r['received_at'],
            'app_version' => $r['app_version'],
            'sdk_version' => $r['sdk_version'],
            'platform' => $r['platform'],
            'properties' => $r['properties'] !== null ? json_decode((string) $r['properties'], true) : null,
            'application_id' => (int) $r['application_id'],
            'app_id' => $r['app_id'] ?? null,
            'app_name' => $r['app_name'] ?? null,
            'icon_url' => isset($r['icon_path']) || isset($r['app_id']) ? AppService::iconUrl(['app_id' => $r['app_id'], 'icon_path' => $r['icon_path'] ?? null]) : null,
            'installation_uid' => $r['installation_uid'] ?? null,
            'external_user_id' => $r['external_user_id'] ?? null,
            'session_uid' => $r['session_uid'] ?? null,
        ];
    }

    public static function eventDetail(int $id): array
    {
        $row = Database::fetch(
            'SELECT e.*, a.app_id, a.name AS app_name, a.icon_path, i.installation_uid, i.external_user_id, s.session_uid
             FROM events e
             JOIN applications a ON a.id = e.application_id
             LEFT JOIN installations i ON i.id = e.installation_id
             LEFT JOIN sessions s ON s.id = e.session_id
             WHERE e.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('Event not found.', 'event_not_found');
        }
        return self::formatEvent($row);
    }

    public static function usersList(array $filters): array
    {
        $range = AdService::resolveRange($filters['from'] ?? null, $filters['to'] ?? null, 30);
        $appDbId = self::resolveAppDbId($filters['app_id'] ?? null);
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $where = ['1 = 1'];
        $params = [];
        if ($appDbId !== null) {
            $where[] = 'i.application_id = ?';
            $params[] = $appDbId;
        }
        if (!empty($filters['search'])) {
            $like = '%' . AppService::escapeLike(trim((string) $filters['search'])) . '%';
            $where[] = '(i.installation_uid LIKE ? OR i.external_user_id LIKE ?)';
            array_push($params, $like, $like);
        }
        if (!empty($filters['version'])) {
            $where[] = 'i.app_version = ?';
            $params[] = (string) $filters['version'];
        }
        if (!empty($filters['from'])) {
            $where[] = 'i.last_seen_at >= ?';
            $params[] = $range['from'] . ' 00:00:00';
        }
        if (!empty($filters['to'])) {
            $where[] = 'i.first_seen_at < ?';
            $params[] = $range['to_exclusive'];
        }
        if (!empty($filters['identified'])) {
            $where[] = $filters['identified'] === 'yes' ? 'i.external_user_id IS NOT NULL' : 'i.external_user_id IS NULL';
        }
        $whereSql = implode(' AND ', $where);
        $joins = 'FROM installations i JOIN applications a ON a.id = i.application_id';
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $sortMap = [
            'last_seen_at' => 'i.last_seen_at',
            'first_seen_at' => 'i.first_seen_at',
            'session_count' => 'i.session_count',
            'total_events' => 'i.total_events',
            'active_days' => 'i.active_days',
        ];
        $sort = $sortMap[$filters['sort'] ?? 'last_seen_at'] ?? 'i.last_seen_at';
        $dir = strtolower((string) ($filters['order'] ?? 'desc')) === 'asc' ? 'ASC' : 'DESC';
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT i.*, a.app_id, a.name AS app_name, a.icon_path
             {$joins} WHERE {$whereSql} ORDER BY {$sort} {$dir}, i.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => self::formatUser($r), $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    private static function formatUser(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'application_id' => (int) $r['application_id'],
            'app_id' => $r['app_id'] ?? null,
            'app_name' => $r['app_name'] ?? null,
            'icon_url' => AppService::iconUrl(['app_id' => $r['app_id'] ?? '', 'icon_path' => $r['icon_path'] ?? null]),
            'installation_uid' => $r['installation_uid'],
            'external_user_id' => $r['external_user_id'],
            'first_seen_at' => $r['first_seen_at'],
            'last_seen_at' => $r['last_seen_at'],
            'app_version' => $r['app_version'],
            'first_app_version' => $r['first_app_version'],
            'sdk_version' => $r['sdk_version'],
            'platform' => $r['platform'],
            'os_version' => $r['os_version'],
            'device_model' => $r['device_model'],
            'locale' => $r['locale'],
            'session_count' => (int) $r['session_count'],
            'active_days' => (int) $r['active_days'],
            'total_events' => (int) $r['total_events'],
        ];
    }

    public static function userDetail(int $id): array
    {
        $row = Database::fetch(
            'SELECT i.*, a.app_id, a.name AS app_name, a.package_name, a.icon_path
             FROM installations i JOIN applications a ON a.id = i.application_id WHERE i.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('User installation not found.', 'user_not_found');
        }
        $user = self::formatUser($row);
        $user['package_name'] = $row['package_name'];
        $sessions = Database::fetchAll(
            'SELECT id, session_uid, started_at, ended_at, duration_seconds, events_count, app_version, sdk_version
             FROM sessions WHERE installation_id = ? ORDER BY started_at DESC LIMIT 50',
            [$id]
        );
        $user['sessions'] = array_map(fn (array $s) => [
            'id' => (int) $s['id'],
            'session_uid' => $s['session_uid'],
            'started_at' => $s['started_at'],
            'ended_at' => $s['ended_at'],
            'duration_seconds' => $s['duration_seconds'] !== null ? (int) $s['duration_seconds'] : null,
            'events_count' => (int) $s['events_count'],
            'app_version' => $s['app_version'],
            'sdk_version' => $s['sdk_version'],
        ], $sessions);
        $events = Database::fetchAll(
            'SELECT e.id, e.name, e.occurred_at, e.app_version, e.sdk_version, e.properties, e.session_id, s.session_uid
             FROM events e LEFT JOIN sessions s ON s.id = e.session_id
             WHERE e.installation_id = ? ORDER BY e.occurred_at DESC, e.id DESC LIMIT 50',
            [$id]
        );
        $user['recent_events'] = array_map(fn (array $e) => [
            'id' => (int) $e['id'],
            'name' => $e['name'],
            'occurred_at' => $e['occurred_at'],
            'app_version' => $e['app_version'],
            'sdk_version' => $e['sdk_version'],
            'properties' => $e['properties'] !== null ? json_decode((string) $e['properties'], true) : null,
            'session_uid' => $e['session_uid'],
        ], $events);
        $links = Database::fetchAll('SELECT external_user_id, linked_at FROM identity_links WHERE installation_id = ? ORDER BY linked_at DESC', [$id]);
        $user['identity_links'] = array_map(fn (array $l) => ['external_user_id' => $l['external_user_id'], 'linked_at' => $l['linked_at']], $links);
        $user['records_count'] = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE installation_id = ?', [$id]);
        return $user;
    }

    public static function sessionsList(array $filters): array
    {
        $range = AdService::resolveRange($filters['from'] ?? null, $filters['to'] ?? null, 30);
        $appDbId = self::resolveAppDbId($filters['app_id'] ?? null);
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $where = ['s.started_at >= ?', 's.started_at < ?'];
        $params = [$range['from'] . ' 00:00:00', $range['to_exclusive']];
        if ($appDbId !== null) {
            $where[] = 's.application_id = ?';
            $params[] = $appDbId;
        }
        if (!empty($filters['installation_id'])) {
            $where[] = 'i.installation_uid = ?';
            $params[] = (string) $filters['installation_id'];
        }
        if (!empty($filters['search'])) {
            $like = '%' . AppService::escapeLike(trim((string) $filters['search'])) . '%';
            $where[] = '(s.session_uid LIKE ? OR i.installation_uid LIKE ? OR i.external_user_id LIKE ?)';
            array_push($params, $like, $like, $like);
        }
        if (!empty($filters['version'])) {
            $where[] = 's.app_version = ?';
            $params[] = (string) $filters['version'];
        }
        $whereSql = implode(' AND ', $where);
        $joins = 'FROM sessions s JOIN applications a ON a.id = s.application_id JOIN installations i ON i.id = s.installation_id';
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT s.*, a.app_id, a.name AS app_name, a.icon_path, i.installation_uid, i.external_user_id
             {$joins} WHERE {$whereSql} ORDER BY s.started_at DESC, s.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'application_id' => (int) $r['application_id'],
            'app_id' => $r['app_id'],
            'app_name' => $r['app_name'],
            'session_uid' => $r['session_uid'],
            'installation_uid' => $r['installation_uid'],
            'external_user_id' => $r['external_user_id'],
            'user_id' => (int) $r['installation_id'],
            'started_at' => $r['started_at'],
            'ended_at' => $r['ended_at'],
            'duration_seconds' => $r['duration_seconds'] !== null ? (int) $r['duration_seconds'] : null,
            'events_count' => (int) $r['events_count'],
            'app_version' => $r['app_version'],
            'sdk_version' => $r['sdk_version'],
        ], $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage, 'range' => ['from' => $range['from'], 'to' => $range['to']]];
    }

    public static function sessionDetail(int $id): array
    {
        $row = Database::fetch(
            'SELECT s.*, a.app_id, a.name AS app_name, a.icon_path, i.installation_uid, i.external_user_id
             FROM sessions s JOIN applications a ON a.id = s.application_id JOIN installations i ON i.id = s.installation_id
             WHERE s.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('Session not found.', 'session_not_found');
        }
        $events = Database::fetchAll(
            'SELECT id, name, occurred_at, app_version, sdk_version, properties FROM events WHERE session_id = ? ORDER BY occurred_at ASC, id ASC LIMIT 500',
            [$id]
        );
        return [
            'id' => (int) $row['id'],
            'app_id' => $row['app_id'],
            'app_name' => $row['app_name'],
            'session_uid' => $row['session_uid'],
            'user_id' => (int) $row['installation_id'],
            'installation_uid' => $row['installation_uid'],
            'external_user_id' => $row['external_user_id'],
            'started_at' => $row['started_at'],
            'ended_at' => $row['ended_at'],
            'duration_seconds' => $row['duration_seconds'] !== null ? (int) $row['duration_seconds'] : null,
            'events_count' => (int) $row['events_count'],
            'app_version' => $row['app_version'],
            'sdk_version' => $row['sdk_version'],
            'events' => array_map(fn (array $e) => [
                'id' => (int) $e['id'],
                'name' => $e['name'],
                'occurred_at' => $e['occurred_at'],
                'app_version' => $e['app_version'],
                'sdk_version' => $e['sdk_version'],
                'properties' => $e['properties'] !== null ? json_decode((string) $e['properties'], true) : null,
            ], $events),
        ];
    }

    public static function dashboard(): array
    {
        $today = gmdate('Y-m-d');
        $yesterday = gmdate('Y-m-d', time() - 86400);
        $todayStart = $today . ' 00:00:00';
        $tomorrowStart = gmdate('Y-m-d', time() + 86400) . ' 00:00:00';
        $yesterdayStart = $yesterday . ' 00:00:00';
        $from7 = gmdate('Y-m-d', time() - 6 * 86400);
        $from7Dt = $from7 . ' 00:00:00';
        $monthStart = gmdate('Y-m-01') . ' 00:00:00';

        $appsRow = Database::fetch(
            "SELECT COUNT(*) total,
                    SUM(status = 'active') active,
                    SUM(status = 'disabled') disabled,
                    SUM(created_at >= ?) new_this_month
             FROM applications",
            [$monthStart]
        );

        $todayMetrics = self::periodMetrics(null, $todayStart, $tomorrowStart, null);
        $yesterdayMetrics = self::periodMetrics(null, $yesterdayStart, $todayStart, null);

        $api = Database::fetch(
            'SELECT COUNT(*) total, COALESCE(SUM(status_code < 500), 0) ok, AVG(duration_ms) avg_ms
             FROM api_logs WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 1 DAY)'
        );
        $apiTotal = (int) ($api['total'] ?? 0);
        $apiAvailability = $apiTotal > 0 ? round((int) $api['ok'] / $apiTotal * 100, 2) : 100.0;

        $series = self::series(null, $from7, $today, null);

        // Per-app usage for the last 7 days.
        $apps = Database::fetchAll('SELECT id, app_id, name, icon_path, status, category FROM applications ORDER BY name');
        $evRows = Database::fetchAll(
            'SELECT application_id, COUNT(*) events, COUNT(DISTINCT installation_id) users
             FROM events WHERE occurred_at >= ? GROUP BY application_id',
            [$from7Dt]
        );
        $seRows = Database::fetchAll(
            'SELECT application_id, COUNT(*) sessions FROM sessions WHERE started_at >= ? GROUP BY application_id',
            [$from7Dt]
        );
        $recRows = Database::fetchAll(
            'SELECT application_id, COUNT(*) records FROM dynamic_records WHERE created_at >= ? GROUP BY application_id',
            [$from7Dt]
        );
        $evMap = array_column($evRows, null, 'application_id');
        $seMap = array_column($seRows, null, 'application_id');
        $recMap = array_column($recRows, null, 'application_id');
        $appUsage = [];
        foreach ($apps as $a) {
            $appUsage[] = [
                'id' => (int) $a['id'],
                'app_id' => $a['app_id'],
                'name' => $a['name'],
                'icon_url' => AppService::iconUrl($a),
                'status' => $a['status'],
                'category' => $a['category'],
                'events' => (int) ($evMap[$a['id']]['events'] ?? 0),
                'active_users' => (int) ($evMap[$a['id']]['users'] ?? 0),
                'sessions' => (int) ($seMap[$a['id']]['sessions'] ?? 0),
                'records' => (int) ($recMap[$a['id']]['records'] ?? 0),
            ];
        }
        usort($appUsage, fn (array $x, array $y) => $y['events'] <=> $x['events']);

        $recentEvents = Database::fetchAll(
            'SELECT e.id, e.name, e.occurred_at, e.properties, a.app_id, a.name AS app_name, a.icon_path,
                    i.installation_uid, i.external_user_id
             FROM events e JOIN applications a ON a.id = e.application_id
             LEFT JOIN installations i ON i.id = e.installation_id
             ORDER BY e.occurred_at DESC, e.id DESC LIMIT 8'
        );
        $recentEventsOut = array_map(fn (array $e) => [
            'id' => (int) $e['id'],
            'name' => $e['name'],
            'occurred_at' => $e['occurred_at'],
            'app_id' => $e['app_id'],
            'app_name' => $e['app_name'],
            'icon_url' => AppService::iconUrl(['app_id' => $e['app_id'], 'icon_path' => $e['icon_path']]),
            'installation_uid' => $e['installation_uid'],
            'external_user_id' => $e['external_user_id'],
        ], $recentEvents);

        $recentApi = Database::fetchAll(
            'SELECT l.id, l.method, l.path, l.status_code, l.duration_ms, l.created_at, l.application_id, a.app_id, a.name AS app_name
             FROM api_logs l LEFT JOIN applications a ON a.id = l.application_id
             ORDER BY l.id DESC LIMIT 10'
        );
        $recentApiOut = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'method' => $r['method'],
            'path' => $r['path'],
            'status_code' => (int) $r['status_code'],
            'duration_ms' => round((float) $r['duration_ms'], 1),
            'created_at' => $r['created_at'],
            'app_id' => $r['app_id'],
            'app_name' => $r['app_name'],
        ], $recentApi);

        $adPerformance = AdService::performance($from7, $today, null);

        return [
            'generated_at' => gmdate('c'),
            'today' => $today,
            'stats' => [
                'total_apps' => (int) ($appsRow['total'] ?? 0),
                'active_apps' => (int) ($appsRow['active'] ?? 0),
                'disabled_apps' => (int) ($appsRow['disabled'] ?? 0),
                'new_apps_this_month' => (int) ($appsRow['new_this_month'] ?? 0),
                'active_users_today' => $todayMetrics['active_users'],
                'active_users_yesterday' => $yesterdayMetrics['active_users'],
                'events_today' => $todayMetrics['events_total'],
                'events_yesterday' => $yesterdayMetrics['events_total'],
                'sessions_today' => $todayMetrics['sessions'],
                'new_installations_today' => $todayMetrics['new_installations'],
                'app_opens_today' => $todayMetrics['app_opens'],
                'usage_seconds_today' => (int) (Database::value('SELECT COALESCE(SUM(duration_seconds), 0) FROM sessions WHERE started_at >= UTC_DATE()') ?? 0),
                'usage_seconds_7d' => (int) (Database::value('SELECT COALESCE(SUM(duration_seconds), 0) FROM sessions WHERE started_at >= ?', [$from7Dt]) ?? 0),
                'api_availability' => $apiAvailability,
                'api_requests_24h' => $apiTotal,
                'api_avg_latency_ms_24h' => $api['avg_ms'] !== null ? round((float) $api['avg_ms'], 1) : 0.0,
            ],
            'activity' => $series,
            'app_usage' => $appUsage,
            'ranking' => array_slice($appUsage, 0, 5),
            'recent_events' => $recentEventsOut,
            'recent_api_activity' => $recentApiOut,
            'identity' => IdentityService::overviewStats(),
            'ad_performance' => [
                'totals' => $adPerformance['totals'],
                'series' => $adPerformance['series'],
                'range' => $adPerformance['range'],
            ],
            'health' => HealthService::summary(),
        ];
    }
}
