<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Validator;

final class AdService
{
    public static function imageUrl(?string $imagePath): ?string
    {
        return $imagePath ? '/uploads/' . ltrim($imagePath, '/') : null;
    }

    public static function effectiveStatus(array $campaign, ?int $impressions = null): string
    {
        if (!(bool) $campaign['active']) {
            return 'paused';
        }
        $now = time();
        if (!empty($campaign['starts_at']) && strtotime($campaign['starts_at'] . ' UTC') > $now) {
            return 'scheduled';
        }
        if (!empty($campaign['ends_at']) && strtotime($campaign['ends_at'] . ' UTC') < $now) {
            return 'ended';
        }
        if (!empty($campaign['impression_limit']) && $impressions !== null && $impressions >= (int) $campaign['impression_limit']) {
            return 'exhausted';
        }
        return 'active';
    }

    /** @return array<int,array> */
    public static function listCampaigns(?string $appFilter = null, ?string $statusFilter = null): array
    {
        $where = ['1 = 1'];
        $params = [];
        if ($appFilter !== null && $appFilter !== '') {
            $app = AppService::findRaw($appFilter);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'EXISTS (SELECT 1 FROM campaign_sources cs WHERE cs.campaign_id = c.id AND cs.application_id = ?)';
            $params[] = $app['id'];
        }
        $campaigns = Database::fetchAll(
            'SELECT c.* FROM campaigns c WHERE ' . implode(' AND ', $where) . ' ORDER BY c.priority DESC, c.created_at DESC, c.id DESC',
            $params
        );
        if ($campaigns === []) {
            return [];
        }
        $ids = array_map(fn (array $c) => (int) $c['id'], $campaigns);
        $ph = Database::placeholders($ids);

        $sources = [];
        foreach (Database::fetchAll(
            "SELECT cs.campaign_id, a.id, a.app_id, a.name, a.icon_path
             FROM campaign_sources cs JOIN applications a ON a.id = cs.application_id
             WHERE cs.campaign_id IN ($ph) ORDER BY a.name",
            $ids
        ) as $r) {
            $sources[(int) $r['campaign_id']][] = [
                'id' => (int) $r['id'],
                'app_id' => $r['app_id'],
                'name' => $r['name'],
                'icon_url' => AppService::iconUrl($r),
            ];
        }
        $placements = [];
        foreach (Database::fetchAll(
            "SELECT campaign_id, placement_key, daily_cap_per_user, session_cap_per_user FROM campaign_placements WHERE campaign_id IN ($ph) ORDER BY placement_key",
            $ids
        ) as $r) {
            $placements[(int) $r['campaign_id']][] = [
                'key' => $r['placement_key'],
                'daily_cap' => $r['daily_cap_per_user'] !== null ? (int) $r['daily_cap_per_user'] : null,
                'session_cap' => $r['session_cap_per_user'] !== null ? (int) $r['session_cap_per_user'] : null,
            ];
        }
        $impressions = [];
        $clicks = [];
        $reach = [];
        foreach (Database::fetchAll(
            "SELECT campaign_id, COUNT(*) c, COUNT(DISTINCT installation_uid) reach FROM ad_impressions WHERE campaign_id IN ($ph) GROUP BY campaign_id",
            $ids
        ) as $r) {
            $impressions[(int) $r['campaign_id']] = (int) $r['c'];
            $reach[(int) $r['campaign_id']] = (int) $r['reach'];
        }
        foreach (Database::fetchAll(
            "SELECT campaign_id, COUNT(*) c FROM ad_clicks WHERE campaign_id IN ($ph) GROUP BY campaign_id",
            $ids
        ) as $r) {
            $clicks[(int) $r['campaign_id']] = (int) $r['c'];
        }
        $destinations = [];
        foreach (Database::fetchAll(
            "SELECT id, app_id, name, icon_path FROM applications WHERE id IN (SELECT DISTINCT destination_app_id FROM campaigns WHERE destination_app_id IS NOT NULL)"
        ) as $r) {
            $destinations[(int) $r['id']] = $r;
        }

        $result = [];
        foreach ($campaigns as $c) {
            $id = (int) $c['id'];
            $imp = $impressions[$id] ?? 0;
            $clk = $clicks[$id] ?? 0;
            $effective = self::effectiveStatus($c, $imp);
            if ($statusFilter !== null && $statusFilter !== '' && $effective !== $statusFilter) {
                continue;
            }
            $destApp = $c['destination_app_id'] !== null && isset($destinations[(int) $c['destination_app_id']]) ? $destinations[(int) $c['destination_app_id']] : null;
            $result[] = [
                'id' => $id,
                'name' => $c['name'],
                'title' => $c['title'],
                'description' => $c['description'],
                'image_url' => self::imageUrl($c['image_path']),
                'destination_type' => $c['destination_type'],
                'destination_app_id' => $c['destination_app_id'] !== null ? (int) $c['destination_app_id'] : null,
                'destination_app' => $destApp ? ['id' => (int) $destApp['id'], 'app_id' => $destApp['app_id'], 'name' => $destApp['name'], 'icon_url' => AppService::iconUrl($destApp)] : null,
                'destination_url' => $c['destination_url'],
                'starts_at' => $c['starts_at'],
                'ends_at' => $c['ends_at'],
                'priority' => (int) $c['priority'],
                'active' => (bool) $c['active'],
                'effective_status' => $effective,
                'impression_limit' => $c['impression_limit'] !== null ? (int) $c['impression_limit'] : null,
                'sources' => $sources[$id] ?? [],
                'placements' => $placements[$id] ?? [],
                'stats' => [
                    'impressions' => $imp,
                    'clicks' => $clk,
                    'ctr' => $imp > 0 ? round($clk / $imp * 100, 2) : 0.0,
                    'reach' => $reach[$id] ?? 0,
                ],
                'created_at' => $c['created_at'],
                'updated_at' => $c['updated_at'],
            ];
        }
        return $result;
    }

    public static function detail(int $id, ?string $from = null, ?string $to = null): array
    {
        $campaign = Database::fetch('SELECT * FROM campaigns WHERE id = ?', [$id]);
        if (!$campaign) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        $all = self::listCampaigns();
        $formatted = null;
        foreach ($all as $item) {
            if ($item['id'] === $id) {
                $formatted = $item;
                break;
            }
        }
        if ($formatted === null) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        $range = self::resolveRange($from, $to, 30);
        [$fromDt, $toExclusive] = [$range['from'] . ' 00:00:00', $range['to_exclusive']];

        $impRows = Database::fetchAll(
            'SELECT DATE(shown_at) d, COUNT(*) c FROM ad_impressions WHERE campaign_id = ? AND shown_at >= ? AND shown_at < ? GROUP BY DATE(shown_at)',
            [$id, $fromDt, $toExclusive]
        );
        $clkRows = Database::fetchAll(
            'SELECT DATE(clicked_at) d, COUNT(*) c FROM ad_clicks WHERE campaign_id = ? AND clicked_at >= ? AND clicked_at < ? GROUP BY DATE(clicked_at)',
            [$id, $fromDt, $toExclusive]
        );
        $impByDate = array_column($impRows, 'c', 'd');
        $clkByDate = array_column($clkRows, 'c', 'd');
        $series = [];
        foreach (self::dateList($range['from'], $range['to']) as $date) {
            $series[] = [
                'date' => $date,
                'impressions' => (int) ($impByDate[$date] ?? 0),
                'clicks' => (int) ($clkByDate[$date] ?? 0),
            ];
        }
        $placementRows = Database::fetchAll(
            'SELECT i.placement_key,
                    COUNT(*) AS impressions,
                    SUM(i.click_count > 0) AS clicked_impressions
             FROM ad_impressions i WHERE i.campaign_id = ? AND i.shown_at >= ? AND i.shown_at < ?
             GROUP BY i.placement_key ORDER BY impressions DESC',
            [$id, $fromDt, $toExclusive]
        );
        $clicksByPlacement = [];
        foreach (Database::fetchAll(
            'SELECT placement_key, COUNT(*) c FROM ad_clicks WHERE campaign_id = ? AND clicked_at >= ? AND clicked_at < ? GROUP BY placement_key',
            [$id, $fromDt, $toExclusive]
        ) as $r) {
            $clicksByPlacement[$r['placement_key']] = (int) $r['c'];
        }
        $placementStats = array_map(function (array $r) use ($clicksByPlacement): array {
            $imp = (int) $r['impressions'];
            $clk = $clicksByPlacement[$r['placement_key']] ?? 0;
            return [
                'placement' => $r['placement_key'],
                'impressions' => $imp,
                'clicks' => $clk,
                'ctr' => $imp > 0 ? round($clk / $imp * 100, 2) : 0.0,
            ];
        }, $placementRows);

        $formatted['range'] = ['from' => $range['from'], 'to' => $range['to']];
        $formatted['series'] = $series;
        $formatted['placement_stats'] = $placementStats;
        return $formatted;
    }

    /** @return array{from:string,to:string,to_exclusive:string,to_dt:string} */
    public static function resolveRange(?string $from, ?string $to, int $defaultDays = 7): array
    {
        $tz = new \DateTimeZone('UTC');
        $toDate = $to !== null && $to !== '' ? self::assertDate($to, 'to') : gmdate('Y-m-d');
        $fromDate = $from !== null && $from !== '' ? self::assertDate($from, 'from') : gmdate('Y-m-d', strtotime($toDate . ' UTC') - ($defaultDays - 1) * 86400);
        if ($fromDate > $toDate) {
            throw ApiException::validation(['from' => ['The from date must be before or equal to the to date.']]);
        }
        $days = (int) ((new \DateTimeImmutable($toDate, $tz))->diff(new \DateTimeImmutable($fromDate, $tz))->days);
        if ($days > 366) {
            throw ApiException::validation(['from' => ['Date range cannot exceed 366 days.']]);
        }
        return [
            'from' => $fromDate,
            'to' => $toDate,
            'to_exclusive' => (new \DateTimeImmutable($toDate, $tz))->modify('+1 day')->format('Y-m-d') . ' 00:00:00',
            'to_dt' => $toDate . ' 23:59:59',
        ];
    }

    private static function assertDate(string $value, string $field): string
    {
        $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
        if (!$dt || $dt->format('Y-m-d') !== $value) {
            throw ApiException::validation([$field => ['Must be a date in YYYY-MM-DD format.']]);
        }
        return $value;
    }

    /** @return array<int,string> */
    public static function dateList(string $from, string $to): array
    {
        $dates = [];
        $cursor = new \DateTimeImmutable($from, new \DateTimeZone('UTC'));
        $end = new \DateTimeImmutable($to, new \DateTimeZone('UTC'));
        while ($cursor <= $end) {
            $dates[] = $cursor->format('Y-m-d');
            $cursor = $cursor->modify('+1 day');
        }
        return $dates;
    }

    private static function parseDateTime(mixed $value, string $field): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (!is_string($value)) {
            throw ApiException::validation([$field => ['Must be an ISO-8601 datetime string.']]);
        }
        try {
            return (new \DateTimeImmutable($value, new \DateTimeZone('UTC')))
                ->setTimezone(new \DateTimeZone('UTC'))
                ->format('Y-m-d H:i:s');
        } catch (\Throwable) {
            throw ApiException::validation([$field => ['Must be a valid datetime.']]);
        }
    }

    /** @return array{0:array<int,int>,1:array<int,array>} source app db ids and normalised placements */
    private static function validateTargeting(array $data): array
    {
        $sourceIds = $data['source_app_ids'] ?? null;
        if (!is_array($sourceIds) || $sourceIds === []) {
            throw ApiException::validation(['source_app_ids' => ['Select at least one source application.']]);
        }
        $resolvedSources = [];
        foreach ($sourceIds as $sourceId) {
            $app = null;
            if (is_int($sourceId) || (is_string($sourceId) && ctype_digit($sourceId))) {
                $app = Database::fetch('SELECT id FROM applications WHERE id = ?', [(int) $sourceId]);
            } elseif (is_string($sourceId)) {
                $app = Database::fetch('SELECT id FROM applications WHERE app_id = ?', [$sourceId]);
            }
            if (!$app) {
                throw ApiException::validation(['source_app_ids' => ["Unknown source application: {$sourceId}."]]);
            }
            $resolvedSources[] = (int) $app['id'];
        }
        $resolvedSources = array_values(array_unique($resolvedSources));
        if (count($resolvedSources) > 100) {
            throw ApiException::validation(['source_app_ids' => ['Too many source applications (max 100).']]);
        }

        $placements = $data['placements'] ?? null;
        if (!is_array($placements) || $placements === [] || !array_is_list($placements)) {
            throw ApiException::validation(['placements' => ['Add at least one display placement.']]);
        }
        if (count($placements) > 10) {
            throw ApiException::validation(['placements' => ['A campaign can have at most 10 placements.']]);
        }
        $normalizedPlacements = [];
        $seen = [];
        foreach ($placements as $i => $placement) {
            if (!is_array($placement)) {
                throw ApiException::validation(["placements.{$i}" => ['Placement must be an object.']]);
            }
            $key = $placement['key'] ?? $placement['placement'] ?? null;
            if (!is_string($key) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $key)) {
                throw ApiException::validation(["placements.{$i}.key" => ['Placement key must be lowercase letters, numbers and underscores.']]);
            }
            if (isset($seen[$key])) {
                throw ApiException::validation(["placements.{$i}.key" => ["Duplicate placement: {$key}."]]);
            }
            $seen[$key] = true;
            $daily = $placement['daily_cap'] ?? null;
            $session = $placement['session_cap'] ?? null;
            foreach (['daily_cap' => $daily, 'session_cap' => $session] as $capName => $cap) {
                if ($cap !== null && (!is_int($cap) || $cap < 1 || $cap > 1000)) {
                    throw ApiException::validation(["placements.{$i}.{$capName}" => ['Caps must be between 1 and 1000, or null for unlimited.']]);
                }
            }
            $normalizedPlacements[] = ['key' => $key, 'daily_cap' => $daily, 'session_cap' => $session];
        }
        return [$resolvedSources, $normalizedPlacements];
    }

    private static function validateDestination(array $data, ?array $existing = null): array
    {
        $type = $data['destination_type'] ?? ($existing['destination_type'] ?? null);
        if (!in_array($type, ['app', 'url'], true)) {
            throw ApiException::validation(['destination_type' => ['Destination type must be app or url.']]);
        }
        $destAppId = array_key_exists('destination_app_id', $data) ? $data['destination_app_id'] : ($existing['destination_app_id'] ?? null);
        $destUrl = array_key_exists('destination_url', $data) ? $data['destination_url'] : ($existing['destination_url'] ?? null);
        if ($type === 'app') {
            if ($destAppId === null || !is_numeric($destAppId)) {
                throw ApiException::validation(['destination_app_id' => ['Select the destination application.']]);
            }
            $app = Database::fetch('SELECT id FROM applications WHERE id = ?', [(int) $destAppId]);
            if (!$app) {
                throw ApiException::validation(['destination_app_id' => ['Destination application not found.']]);
            }
            return ['destination_type' => 'app', 'destination_app_id' => (int) $destAppId, 'destination_url' => null];
        }
        if (!is_string($destUrl) || $destUrl === '') {
            throw ApiException::validation(['destination_url' => ['A destination URL is required for URL campaigns.']]);
        }
        $parts = parse_url($destUrl);
        if (!filter_var($destUrl, FILTER_VALIDATE_URL) || !isset($parts['scheme']) || !in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
            throw ApiException::validation(['destination_url' => ['Destination URL must be a valid http(s) URL.']]);
        }
        if (mb_strlen($destUrl) > 500) {
            throw ApiException::validation(['destination_url' => ['Destination URL must be at most 500 characters.']]);
        }
        return ['destination_type' => 'url', 'destination_app_id' => null, 'destination_url' => $destUrl];
    }

    public static function create(array $data, int $ownerId, ?string $ipHash = null): array
    {
        $v = Validator::validate($data, [
            'name' => 'required|string|min:2|max:120',
            'title' => 'required|string|min:1|max:160',
            'description' => 'nullable|string|max:2000',
            'priority' => 'nullable|integer|min:0|max:1000',
            'active' => 'nullable|boolean',
            'impression_limit' => 'nullable|integer|min:1|max:100000000',
        ]);
        $destination = self::validateDestination($data);
        [$sources, $placements] = self::validateTargeting($data);
        $startsAt = self::parseDateTime($data['starts_at'] ?? null, 'starts_at');
        $endsAt = self::parseDateTime($data['ends_at'] ?? null, 'ends_at');
        if ($startsAt !== null && $endsAt !== null && $endsAt <= $startsAt) {
            throw ApiException::validation(['ends_at' => ['End date must be after the start date.']]);
        }
        $imagePath = null;
        if (isset($data['image']) && is_string($data['image']) && $data['image'] !== '') {
            $imagePath = AppService::saveImageFromDataUrl($data['image'], 'ads', 'campaign');
        }
        $id = Database::transaction(function () use ($v, $destination, $sources, $placements, $startsAt, $endsAt, $imagePath, $ownerId, $ipHash): int {
            $id = Database::insert(
                'INSERT INTO campaigns (name, title, description, image_path, destination_type, destination_app_id, destination_url,
                    starts_at, ends_at, priority, active, impression_limit, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                [
                    $v['name'], $v['title'], $v['description'] ?? null, $imagePath,
                    $destination['destination_type'], $destination['destination_app_id'], $destination['destination_url'],
                    $startsAt, $endsAt, $v['priority'] ?? 0, ($v['active'] ?? true) ? 1 : 0, $v['impression_limit'] ?? null,
                ]
            );
            foreach ($sources as $sourceId) {
                Database::execute('INSERT INTO campaign_sources (campaign_id, application_id) VALUES (?, ?)', [$id, $sourceId]);
            }
            foreach ($placements as $p) {
                Database::execute(
                    'INSERT INTO campaign_placements (campaign_id, placement_key, daily_cap_per_user, session_cap_per_user) VALUES (?, ?, ?, ?)',
                    [$id, $p['key'], $p['daily_cap'], $p['session_cap']]
                );
            }
            AuditService::owner($ownerId, 'campaign.created', 'campaign', (string) $id, ['name' => $v['name'], 'sources' => $sources], $ipHash);
            return $id;
        });
        return self::detail($id);
    }

    public static function update(int $id, array $data, int $ownerId, ?string $ipHash = null): array
    {
        $existing = Database::fetch('SELECT * FROM campaigns WHERE id = ?', [$id]);
        if (!$existing) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        $v = Validator::validate($data, [
            'name' => 'sometimes|string|min:2|max:120',
            'title' => 'sometimes|string|min:1|max:160',
            'description' => 'nullable|string|max:2000',
            'priority' => 'nullable|integer|min:0|max:1000',
            'active' => 'nullable|boolean',
            'impression_limit' => 'nullable|integer|min:1|max:100000000',
        ]);
        // Validator ignores absent fields; enforce provided semantics manually.
        $updates = [];
        foreach (['name', 'title'] as $field) {
            if (array_key_exists($field, $data)) {
                if (!is_string($data[$field]) || trim($data[$field]) === '') {
                    throw ApiException::validation([$field => ['This field is required and must be a string.']]);
                }
                $updates[$field] = trim($data[$field]);
            }
        }
        if (array_key_exists('description', $data)) {
            $updates['description'] = $data['description'];
        }
        if (array_key_exists('priority', $data)) {
            $updates['priority'] = $data['priority'] === null ? 0 : $v['priority'];
        }
        if (array_key_exists('active', $data)) {
            $updates['active'] = ($data['active'] ?? true) ? 1 : 0;
        }
        if (array_key_exists('impression_limit', $data)) {
            $updates['impression_limit'] = $data['impression_limit'];
        }
        if (array_key_exists('destination_type', $data) || array_key_exists('destination_app_id', $data) || array_key_exists('destination_url', $data)) {
            $updates = array_merge($updates, self::validateDestination($data, $existing));
        }
        if (array_key_exists('starts_at', $data) || array_key_exists('ends_at', $data)) {
            $startsAt = array_key_exists('starts_at', $data) ? self::parseDateTime($data['starts_at'], 'starts_at') : $existing['starts_at'];
            $endsAt = array_key_exists('ends_at', $data) ? self::parseDateTime($data['ends_at'], 'ends_at') : $existing['ends_at'];
            if ($startsAt !== null && $endsAt !== null && $endsAt <= $startsAt) {
                throw ApiException::validation(['ends_at' => ['End date must be after the start date.']]);
            }
            $updates['starts_at'] = $startsAt;
            $updates['ends_at'] = $endsAt;
        }
        $sources = null;
        $placements = null;
        if (array_key_exists('source_app_ids', $data) || array_key_exists('placements', $data)) {
            $merged = [
                'source_app_ids' => array_key_exists('source_app_ids', $data) ? $data['source_app_ids'] : array_map(
                    fn (array $r) => (int) $r['application_id'],
                    Database::fetchAll('SELECT application_id FROM campaign_sources WHERE campaign_id = ?', [$id])
                ),
                'placements' => array_key_exists('placements', $data) ? $data['placements'] : array_map(
                    fn (array $r) => ['key' => $r['placement_key'], 'daily_cap' => $r['daily_cap_per_user'] !== null ? (int) $r['daily_cap_per_user'] : null, 'session_cap' => $r['session_cap_per_user'] !== null ? (int) $r['session_cap_per_user'] : null],
                    Database::fetchAll('SELECT * FROM campaign_placements WHERE campaign_id = ?', [$id])
                ),
            ];
            [$sources, $placements] = self::validateTargeting($merged);
        }
        $oldImage = $existing['image_path'];
        $newImage = null;
        if (isset($data['image']) && is_string($data['image']) && $data['image'] !== '') {
            $newImage = AppService::saveImageFromDataUrl($data['image'], 'ads', 'campaign');
            $updates['image_path'] = $newImage;
        }
        Database::transaction(function () use ($id, $updates, $sources, $placements, $ownerId, $ipHash, $data): void {
            if ($updates !== []) {
                $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
                $params = array_values($updates);
                $params[] = $id;
                Database::execute("UPDATE campaigns SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
            }
            if ($sources !== null) {
                Database::execute('DELETE FROM campaign_sources WHERE campaign_id = ?', [$id]);
                foreach ($sources as $sourceId) {
                    Database::execute('INSERT INTO campaign_sources (campaign_id, application_id) VALUES (?, ?)', [$id, $sourceId]);
                }
            }
            if ($placements !== null) {
                Database::execute('DELETE FROM campaign_placements WHERE campaign_id = ?', [$id]);
                foreach ($placements as $p) {
                    Database::execute(
                        'INSERT INTO campaign_placements (campaign_id, placement_key, daily_cap_per_user, session_cap_per_user) VALUES (?, ?, ?, ?)',
                        [$id, $p['key'], $p['daily_cap'], $p['session_cap']]
                    );
                }
            }
            AuditService::owner($ownerId, 'campaign.updated', 'campaign', (string) $id, ['fields' => array_keys($updates), 'sources_updated' => $sources !== null, 'placements_updated' => $placements !== null], $ipHash);
        });
        if ($newImage !== null && $oldImage && $oldImage !== $newImage) {
            AppService::deleteStoredFile((string) $oldImage);
        }
        return self::detail($id);
    }

    public static function toggle(int $id, bool $active, int $ownerId, ?string $ipHash = null): array
    {
        $existing = Database::fetch('SELECT id FROM campaigns WHERE id = ?', [$id]);
        if (!$existing) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        Database::execute('UPDATE campaigns SET active = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$active ? 1 : 0, $id]);
        AuditService::owner($ownerId, $active ? 'campaign.activated' : 'campaign.paused', 'campaign', (string) $id, [], $ipHash);
        return self::detail($id);
    }

    public static function delete(int $id, int $ownerId, ?string $ipHash = null): void
    {
        $existing = Database::fetch('SELECT * FROM campaigns WHERE id = ?', [$id]);
        if (!$existing) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        Database::execute('DELETE FROM campaigns WHERE id = ?', [$id]);
        if (!empty($existing['image_path'])) {
            AppService::deleteStoredFile((string) $existing['image_path']);
        }
        AuditService::owner($ownerId, 'campaign.deleted', 'campaign', (string) $id, ['name' => $existing['name']], $ipHash);
    }

    public static function performance(?string $from, ?string $to, ?string $appId): array
    {
        $range = self::resolveRange($from, $to, 7);
        $fromDt = $range['from'] . ' 00:00:00';
        $toExclusive = $range['to_exclusive'];
        $appDbId = null;
        if ($appId !== null && $appId !== '') {
            $appDbId = (int) AppService::requireRaw($appId)['id'];
        }
        $where = 'shown_at >= ? AND shown_at < ?';
        $params = [$fromDt, $toExclusive];
        if ($appDbId !== null) {
            $where .= ' AND application_id = ?';
            $params[] = $appDbId;
        }
        $impressions = (int) Database::value("SELECT COUNT(*) FROM ad_impressions WHERE {$where}", $params);
        $clicks = (int) Database::value("SELECT COUNT(*) FROM ad_clicks WHERE clicked_at >= ? AND clicked_at < ?" . ($appDbId !== null ? ' AND application_id = ?' : ''), $appDbId !== null ? [$fromDt, $toExclusive, $appDbId] : [$fromDt, $toExclusive]);
        $reach = (int) Database::value("SELECT COUNT(DISTINCT installation_uid) FROM ad_impressions WHERE {$where}", $params);

        $impRows = Database::fetchAll("SELECT DATE(shown_at) d, COUNT(*) c FROM ad_impressions WHERE {$where} GROUP BY DATE(shown_at)", $params);
        $clkRows = Database::fetchAll(
            "SELECT DATE(clicked_at) d, COUNT(*) c FROM ad_clicks WHERE clicked_at >= ? AND clicked_at < ?" . ($appDbId !== null ? ' AND application_id = ?' : '') . ' GROUP BY DATE(clicked_at)',
            $appDbId !== null ? [$fromDt, $toExclusive, $appDbId] : [$fromDt, $toExclusive]
        );
        $impByDate = array_column($impRows, 'c', 'd');
        $clkByDate = array_column($clkRows, 'c', 'd');
        $series = [];
        foreach (self::dateList($range['from'], $range['to']) as $date) {
            $series[] = [
                'date' => $date,
                'impressions' => (int) ($impByDate[$date] ?? 0),
                'clicks' => (int) ($clkByDate[$date] ?? 0),
            ];
        }
        $placementRows = Database::fetchAll(
            "SELECT placement_key,
                    COUNT(*) AS impressions,
                    SUM(click_count > 0) AS clicked_impressions,
                    COUNT(DISTINCT installation_uid) AS reach
             FROM ad_impressions WHERE {$where} GROUP BY placement_key ORDER BY impressions DESC",
            $params
        );
        $clicksByPlacement = [];
        foreach (Database::fetchAll(
            'SELECT placement_key, COUNT(*) c FROM ad_clicks WHERE clicked_at >= ? AND clicked_at < ?' . ($appDbId !== null ? ' AND application_id = ?' : '') . ' GROUP BY placement_key',
            $appDbId !== null ? [$fromDt, $toExclusive, $appDbId] : [$fromDt, $toExclusive]
        ) as $r) {
            $clicksByPlacement[$r['placement_key']] = (int) $r['c'];
        }
        $placements = array_map(function (array $r) use ($clicksByPlacement): array {
            $imp = (int) $r['impressions'];
            $clk = $clicksByPlacement[$r['placement_key']] ?? 0;
            return [
                'placement' => $r['placement_key'],
                'impressions' => $imp,
                'clicks' => $clk,
                'ctr' => $imp > 0 ? round($clk / $imp * 100, 2) : 0.0,
                'reach' => (int) $r['reach'],
            ];
        }, $placementRows);

        $campaigns = self::listCampaigns();
        $campaignRows = array_map(fn (array $c) => [
            'id' => $c['id'],
            'name' => $c['name'],
            'title' => $c['title'],
            'effective_status' => $c['effective_status'],
            'priority' => $c['priority'],
            'impressions' => $c['stats']['impressions'],
            'clicks' => $c['stats']['clicks'],
            'ctr' => $c['stats']['ctr'],
            'reach' => $c['stats']['reach'],
            'impression_limit' => $c['impression_limit'],
        ], $campaigns);

        return [
            'range' => ['from' => $range['from'], 'to' => $range['to']],
            'totals' => [
                'impressions' => $impressions,
                'clicks' => $clicks,
                'ctr' => $impressions > 0 ? round($clicks / $impressions * 100, 2) : 0.0,
                'reach' => $reach,
                'active_campaigns' => count(array_filter($campaigns, fn (array $c) => $c['effective_status'] === 'active')),
                'total_campaigns' => count($campaigns),
            ],
            'series' => $series,
            'placements' => $placements,
            'campaigns' => $campaignRows,
        ];
    }

    private static function campaignTargetedToApp(int $campaignId, int $appDbId, string $placementKey): ?array
    {
        return Database::fetch(
            'SELECT c.*, p.placement_key, p.daily_cap_per_user, p.session_cap_per_user
             FROM campaigns c
             JOIN campaign_sources s ON s.campaign_id = c.id AND s.application_id = ?
             JOIN campaign_placements p ON p.campaign_id = c.id AND p.placement_key = ?
             WHERE c.id = ?',
            [$appDbId, $placementKey, $campaignId]
        );
    }

    public static function eligibleForClient(array $app, string $placement, ?string $installationId, ?string $sessionId, int $limit = 3): array
    {
        if (!preg_match('/^[a-z][a-z0-9_]{1,63}$/', $placement)) {
            throw ApiException::validation(['placement' => ['Placement must be lowercase letters, numbers and underscores.']]);
        }
        $limit = max(1, min(5, $limit));
        if ($installationId !== null && !preg_match('/^[A-Za-z0-9._:-]{6,80}$/', $installationId)) {
            throw ApiException::validation(['installation_id' => ['installation_id has an invalid format.']]);
        }
        if ($sessionId !== null && !preg_match('/^[A-Za-z0-9._:-]{4,80}$/', $sessionId)) {
            throw ApiException::validation(['session_id' => ['session_id has an invalid format.']]);
        }
        $rows = Database::fetchAll(
            'SELECT c.*, p.placement_key, p.daily_cap_per_user, p.session_cap_per_user
             FROM campaigns c
             JOIN campaign_sources s ON s.campaign_id = c.id AND s.application_id = ?
             JOIN campaign_placements p ON p.campaign_id = c.id AND p.placement_key = ?
             WHERE c.active = 1
               AND (c.starts_at IS NULL OR c.starts_at <= UTC_TIMESTAMP())
               AND (c.ends_at IS NULL OR c.ends_at >= UTC_TIMESTAMP())
               AND (c.impression_limit IS NULL OR (SELECT COUNT(*) FROM ad_impressions ai WHERE ai.campaign_id = c.id) < c.impression_limit)
             ORDER BY c.priority DESC, c.id DESC',
            [$app['id'], $placement]
        );
        $result = [];
        foreach ($rows as $row) {
            $campaignId = (int) $row['id'];
            if ($row['daily_cap_per_user'] !== null && $installationId !== null) {
                $todayCount = (int) Database::value(
                    'SELECT COUNT(*) FROM ad_impressions WHERE campaign_id = ? AND placement_key = ? AND installation_uid = ? AND shown_at >= UTC_DATE()',
                    [$campaignId, $placement, $installationId]
                );
                if ($todayCount >= (int) $row['daily_cap_per_user']) {
                    continue;
                }
            }
            if ($row['session_cap_per_user'] !== null && $sessionId !== null) {
                $sessionCount = (int) Database::value(
                    'SELECT COUNT(*) FROM ad_impressions WHERE campaign_id = ? AND placement_key = ? AND session_uid = ?',
                    [$campaignId, $placement, $sessionId]
                );
                if ($sessionCount >= (int) $row['session_cap_per_user']) {
                    continue;
                }
            }
            $result[] = self::clientCampaign($row, $placement);
            if (count($result) >= $limit) {
                break;
            }
        }
        return $result;
    }

    private static function clientCampaign(array $row, string $placement): array
    {
        $destination = ['type' => $row['destination_type'], 'url' => $row['destination_url'], 'app' => null, 'primary_url' => $row['destination_url']];
        if ($row['destination_type'] === 'app' && $row['destination_app_id'] !== null) {
            $destApp = Database::fetch(
                'SELECT id, app_id, name, package_name, description, category, icon_path, current_version, myket_url, bazaar_url, website_url, release_status, catalog_listed FROM applications WHERE id = ?',
                [(int) $row['destination_app_id']]
            );
            if ($destApp) {
                $destination['app'] = [
                    'app_id' => $destApp['app_id'],
                    'name' => $destApp['name'],
                    'package_name' => $destApp['package_name'],
                    'description' => $destApp['description'],
                    'category' => $destApp['category'],
                    'icon_url' => AppService::iconUrl($destApp),
                    'current_version' => $destApp['current_version'],
                    'myket_url' => $destApp['myket_url'],
                    'bazaar_url' => $destApp['bazaar_url'],
                    'website_url' => $destApp['website_url'],
                    'release_status' => $destApp['release_status'],
                ];
                $destination['primary_url'] = $destApp['myket_url'] ?: ($destApp['bazaar_url'] ?: $destApp['website_url']);
            }
        }
        return [
            'campaign_id' => (int) $row['id'],
            'placement' => $placement,
            'title' => $row['title'],
            'description' => $row['description'],
            'image_url' => self::imageUrl($row['image_path']),
            'priority' => (int) $row['priority'],
            'destination' => $destination,
        ];
    }

    public static function recordImpression(array $app, array $data): array
    {
        $v = Validator::validate($data, [
            'campaign_id' => 'required|integer|min:1',
            'placement' => 'required|string|min:2|max:64',
            'impression_id' => 'required|string|min:8|max:80',
            'installation_id' => 'nullable|string|max:80',
            'session_id' => 'nullable|string|max:80',
        ]);
        $placement = $v['placement'];
        if (!preg_match('/^[a-z][a-z0-9_]{1,63}$/', $placement)) {
            throw ApiException::validation(['placement' => ['Placement has an invalid format.']]);
        }
        if (!preg_match('/^[A-Za-z0-9._:-]{8,80}$/', $v['impression_id'])) {
            throw ApiException::validation(['impression_id' => ['impression_id has an invalid format.']]);
        }
        $campaign = self::campaignTargetedToApp((int) $v['campaign_id'], (int) $app['id'], $placement);
        if (!$campaign) {
            throw ApiException::notFound('Campaign is not available for this application and placement.', 'campaign_not_found');
        }
        $existing = Database::fetch(
            'SELECT id FROM ad_impressions WHERE application_id = ? AND impression_uid = ?',
            [$app['id'], $v['impression_id']]
        );
        if ($existing) {
            return ['id' => (int) $existing['id'], 'duplicate' => true];
        }
        try {
            $id = Database::insert(
                'INSERT INTO ad_impressions (application_id, campaign_id, placement_key, installation_uid, session_uid, impression_uid, shown_at)
                 VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))',
                [
                    $app['id'], $v['campaign_id'], $placement,
                    $v['installation_id'] ?? null, $v['session_id'] ?? null, $v['impression_id'],
                ]
            );
        } catch (\PDOException $e) {
            if (str_contains($e->getMessage(), '1062') || str_contains($e->getMessage(), 'Duplicate')) {
                $existing = Database::fetch('SELECT id FROM ad_impressions WHERE application_id = ? AND impression_uid = ?', [$app['id'], $v['impression_id']]);
                return ['id' => (int) ($existing['id'] ?? 0), 'duplicate' => true];
            }
            throw $e;
        }
        return ['id' => $id, 'duplicate' => false];
    }

    public static function recordClick(array $app, array $data): array
    {
        $v = Validator::validate($data, [
            'campaign_id' => 'required|integer|min:1',
            'placement' => 'required|string|min:2|max:64',
            'click_id' => 'required|string|min:8|max:80',
            'impression_id' => 'nullable|string|max:80',
            'installation_id' => 'nullable|string|max:80',
        ]);
        $placement = $v['placement'];
        if (!preg_match('/^[a-z][a-z0-9_]{1,63}$/', $placement)) {
            throw ApiException::validation(['placement' => ['Placement has an invalid format.']]);
        }
        if (!preg_match('/^[A-Za-z0-9._:-]{8,80}$/', $v['click_id'])) {
            throw ApiException::validation(['click_id' => ['click_id has an invalid format.']]);
        }
        $campaign = self::campaignTargetedToApp((int) $v['campaign_id'], (int) $app['id'], $placement);
        if (!$campaign) {
            throw ApiException::notFound('Campaign is not available for this application and placement.', 'campaign_not_found');
        }
        $existing = Database::fetch('SELECT id FROM ad_clicks WHERE application_id = ? AND click_uid = ?', [$app['id'], $v['click_id']]);
        if ($existing) {
            return ['id' => (int) $existing['id'], 'duplicate' => true];
        }
        $impression = null;
        if (!empty($v['impression_id'])) {
            $impression = Database::fetch(
                'SELECT id, installation_uid FROM ad_impressions WHERE application_id = ? AND impression_uid = ? AND campaign_id = ?',
                [$app['id'], $v['impression_id'], $v['campaign_id']]
            );
        }
        try {
            $id = Database::insert(
                'INSERT INTO ad_clicks (application_id, campaign_id, placement_key, impression_id, click_uid, installation_uid, clicked_at)
                 VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3))',
                [
                    $app['id'], $v['campaign_id'], $placement, $impression['id'] ?? null, $v['click_id'],
                    $impression['installation_uid'] ?? ($v['installation_id'] ?? null),
                ]
            );
        } catch (\PDOException $e) {
            if (str_contains($e->getMessage(), '1062') || str_contains($e->getMessage(), 'Duplicate')) {
                $existing = Database::fetch('SELECT id FROM ad_clicks WHERE application_id = ? AND click_uid = ?', [$app['id'], $v['click_id']]);
                return ['id' => (int) ($existing['id'] ?? 0), 'duplicate' => true];
            }
            throw $e;
        }
        if ($impression) {
            Database::execute(
                'UPDATE ad_impressions SET clicked_at = COALESCE(clicked_at, UTC_TIMESTAMP(3)), click_count = click_count + 1 WHERE id = ?',
                [$impression['id']]
            );
        }
        return ['id' => $id, 'duplicate' => false];
    }
}
