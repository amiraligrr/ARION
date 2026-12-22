<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Settings;

/**
 * Server-side achievements, point rules, ledger, and leaderboards.
 * Points are awarded only by evaluating ingested events against server-side rules — never from client-provided values.
 */
final class GamificationService
{
    public const OPERATORS = ['>=', '>', '<=', '<', '==', '!=', 'contains'];

    // ───────────────────────────── Rule matching ─────────────────────────────

    public static function normalizeRule(mixed $rule, bool $forAchievement = true): array
    {
        if (!is_array($rule)) {
            throw ApiException::validation(['rule' => ['Rule must be a JSON object.']]);
        }
        $event = $rule['event'] ?? null;
        if (!is_string($event) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $event)) {
            throw ApiException::validation(['rule.event' => ['Rule event must be a valid event name.']]);
        }
        $clean = ['event' => $event];
        if (isset($rule['property']) && $rule['property'] !== '' && $rule['property'] !== null) {
            $prop = $rule['property'];
            if (!is_string($prop) || !preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/', $prop)) {
                throw ApiException::validation(['rule.property' => ['Property must be a simple top-level property name.']]);
            }
            $op = $rule['operator'] ?? '==';
            if (!in_array($op, self::OPERATORS, true)) {
                throw ApiException::validation(['rule.operator' => ['Operator must be one of: ' . implode(', ', self::OPERATORS)]]);
            }
            if (!array_key_exists('value', $rule) || $rule['value'] === null) {
                throw ApiException::validation(['rule.value' => ['A comparison value is required when property is set.']]);
            }
            $value = $rule['value'];
            if (in_array($op, ['>=', '>', '<=', '<'], true) && (!is_int($value) && !is_float($value) && !is_numeric($value))) {
                throw ApiException::validation(['rule.value' => ['Numeric operator requires a numeric value.']]);
            }
            if (!is_scalar($value)) {
                throw ApiException::validation(['rule.value' => ['Comparison value must be a scalar.']]);
            }
            $clean['property'] = $prop;
            $clean['operator'] = $op;
            $clean['value'] = is_string($value) ? mb_substr($value, 0, 200) : $value;
        }
        $count = $rule['count'] ?? 1;
        if (is_bool($count) || !is_int($count) && !(is_string($count) && ctype_digit($count))) {
            throw ApiException::validation(['rule.count' => ['Count must be an integer between 1 and 100000.']]);
        }
        $count = (int) $count;
        if ($count < 1 || $count > 100000) {
            throw ApiException::validation(['rule.count' => ['Count must be between 1 and 100000.']]);
        }
        $clean['count'] = $forAchievement ? $count : 1;
        if (array_key_exists('cross_app', $rule)) {
            if (!is_bool($rule['cross_app'])) {
                throw ApiException::validation(['rule.cross_app' => ['cross_app must be a boolean.']]);
            }
            if ($rule['cross_app']) {
                $clean['cross_app'] = true;
            }
        }
        return $clean;
    }

    private static function propertyValue(array $properties, string $property): mixed
    {
        if (array_key_exists($property, $properties)) {
            return $properties[$property];
        }
        return null;
    }

    public static function matchesRule(array $rule, string $eventName, array $properties): bool
    {
        if (($rule['event'] ?? '') !== $eventName) {
            return false;
        }
        if (!isset($rule['property'])) {
            return true;
        }
        $actual = self::propertyValue($properties, (string) $rule['property']);
        if ($actual === null) {
            return false;
        }
        $expected = $rule['value'] ?? null;
        $op = $rule['operator'] ?? '==';
        if (in_array($op, ['>=', '>', '<=', '<'], true)) {
            if (!is_numeric($actual) || !is_numeric($expected)) {
                return false;
            }
            $a = (float) $actual;
            $b = (float) $expected;
            return match ($op) {
                '>=' => $a >= $b,
                '>' => $a > $b,
                '<=' => $a <= $b,
                '<' => $a < $b,
                default => false,
            };
        }
        if ($op === 'contains') {
            if (is_array($actual)) {
                return in_array($expected, $actual, true);
            }
            return is_scalar($actual) && stripos((string) $actual, (string) $expected) !== false;
        }
        $equal = (is_numeric($actual) && is_numeric($expected)) ? ((float) $actual === (float) $expected) : ((string) $actual === (string) $expected);
        return $op === '!=' ? !$equal : $equal;
    }

    public static function countMatchingEvents(int $appDbId, int $userId, array $rule): int
    {
        $where = ['e.application_id = ?', 'i.arion_user_id = ?', 'e.name = ?'];
        $params = [$appDbId, $userId, (string) $rule['event']];
        if (isset($rule['property'])) {
            $path = '$."' . $rule['property'] . '"';
            $value = $rule['value'] ?? '';
            $op = $rule['operator'] ?? '==';
            if (in_array($op, ['>=', '>', '<=', '<'], true)) {
                $sqlOp = ['>=' => '>=', '>' => '>', '<=' => '<=', '<' => '<'][$op];
                $where[] = "CAST(JSON_UNQUOTE(JSON_EXTRACT(e.properties, ?)) AS DECIMAL(30,10)) {$sqlOp} ?";
                $params[] = $path;
                $params[] = (float) $value;
            } elseif ($op === 'contains') {
                $where[] = "CAST(JSON_UNQUOTE(JSON_EXTRACT(e.properties, ?)) AS CHAR) LIKE ?";
                $params[] = $path;
                $params[] = '%' . AppService::escapeLike((string) $value) . '%';
            } elseif ($op === '!=') {
                $where[] = "CAST(JSON_UNQUOTE(JSON_EXTRACT(e.properties, ?)) AS CHAR) <> ?";
                $params[] = $path;
                $params[] = (string) $value;
            } else {
                if (is_numeric($value)) {
                    $where[] = "CAST(JSON_UNQUOTE(JSON_EXTRACT(e.properties, ?)) AS DECIMAL(30,10)) = ?";
                    $params[] = $path;
                    $params[] = (float) $value;
                } else {
                    $where[] = "CAST(JSON_UNQUOTE(JSON_EXTRACT(e.properties, ?)) AS CHAR) = ?";
                    $params[] = $path;
                    $params[] = (string) $value;
                }
            }
        }
        $sql = 'SELECT COUNT(*) FROM events e JOIN installations i ON i.id = e.installation_id WHERE ' . implode(' AND ', $where);
        return (int) Database::value($sql, $params);
    }

    // ───────────────────────────── Event evaluation ─────────────────────────────

    /**
     * Evaluate freshly ingested events for linked ARION users.
     * @param array<int,array{event_uid:string,name:string,properties:?array}> $events
     */
    public static function processEvents(array $app, ?int $arionUserId, array $events): void
    {
        if ($arionUserId === null || $events === []) {
            return;
        }
        $appDbId = (int) $app['id'];
        $achievements = Database::fetchAll(
            'SELECT * FROM achievements WHERE active = 1 AND (scope_id = 0 OR application_id = ?)',
            [$appDbId]
        );
        $pointRules = Database::fetchAll(
            'SELECT * FROM point_rules WHERE active = 1 AND (scope_id = 0 OR application_id = ?)',
            [$appDbId]
        );
        if ($achievements === [] && $pointRules === []) {
            return;
        }
        $user = IdentityService::findById($arionUserId);
        if (!$user || $user['status'] !== 'active') {
            return;
        }
        $unlocked = [];
        foreach (Database::fetchAll('SELECT achievement_id FROM user_achievements WHERE user_id = ?', [$arionUserId]) as $u) {
            $unlocked[(int) $u['achievement_id']] = true;
        }
        foreach ($events as $event) {
            $name = (string) $event['name'];
            $props = is_array($event['properties'] ?? null) ? $event['properties'] : [];
            $eventUid = (string) $event['event_uid'];
            foreach ($pointRules as $ruleRow) {
                $rule = json_decode((string) $ruleRow['conditions'], true);
                $rule = is_array($rule) ? $rule : ['event' => $ruleRow['event'], 'count' => 1];
                $rule['event'] = $ruleRow['event'];
                if (!self::matchesRule($rule, $name, $props)) {
                    continue;
                }
                $points = (int) $ruleRow['points'];
                if ($points === 0) {
                    continue;
                }
                if ($ruleRow['daily_limit'] !== null) {
                    $todayCount = (int) Database::value(
                        "SELECT COUNT(*) FROM points_ledger WHERE user_id = ? AND source_type = 'rule' AND source_id LIKE ? AND created_at >= UTC_DATE()",
                        [$arionUserId, 'rule:' . $ruleRow['id'] . ':%']
                    );
                    if ($todayCount >= (int) $ruleRow['daily_limit']) {
                        continue;
                    }
                }
                $ledgerId = Database::insert(
                    'INSERT IGNORE INTO points_ledger (user_id, application_id, points, reason, source_type, source_id, idempotency_key, created_at)
                     VALUES (?, ?, ?, ?, "rule", ?, ?, UTC_TIMESTAMP())',
                    [
                        $arionUserId, $ruleRow['application_id'] !== null ? (int) $ruleRow['application_id'] : $appDbId, $points,
                        mb_substr((string) ($ruleRow['description'] ?: ('Event: ' . $name)), 0, 160), 'rule:' . $ruleRow['id'] . ':' . $eventUid,
                        'rule:' . $ruleRow['id'] . ':' . $eventUid,
                    ]
                );
                if ($ledgerId > 0) {
                    Database::execute('UPDATE arion_users SET points_balance = points_balance + ? WHERE id = ?', [$points, $arionUserId]);
                }
            }
            foreach ($achievements as $ach) {
                $achId = (int) $ach['id'];
                if (isset($unlocked[$achId])) {
                    continue;
                }
                $rule = json_decode((string) $ach['rule'], true);
                if (!is_array($rule) || !self::matchesRule($rule, $name, $props)) {
                    continue;
                }
                if (!empty($rule['cross_app']) && !self::hasOtherAppAchievement($arionUserId, $appDbId)) {
                    continue;
                }
                $target = max(1, (int) ($rule['count'] ?? 1));
                $current = $target;
                if ($target > 1) {
                    $current = self::countMatchingEvents($appDbId, $arionUserId, $rule);
                    if ($current < $target) {
                        continue;
                    }
                }
                $unlockedRow = Database::insert(
                    'INSERT IGNORE INTO user_achievements (user_id, achievement_id, application_id, unlocked_at, progress_current, progress_target, metadata)
                     VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?)',
                    [$arionUserId, $achId, $ach['application_id'], min($current, $target), $target, json_encode(['event' => $name, 'event_uid' => $eventUid])]
                );
                if ($unlockedRow > 0) {
                    $unlocked[$achId] = true;
                    $points = (int) $ach['points'];
                    if ($points > 0) {
                        $key = 'ach:' . $achId . ':' . $arionUserId;
                        $ledgerId = Database::insert(
                            'INSERT IGNORE INTO points_ledger (user_id, application_id, points, reason, source_type, source_id, idempotency_key, created_at)
                             VALUES (?, ?, ?, ?, "achievement", ?, ?, UTC_TIMESTAMP())',
                            [$arionUserId, $ach['application_id'] !== null ? (int) $ach['application_id'] : $appDbId, $points, mb_substr('Achievement: ' . $ach['name'], 0, 160), (string) $achId, $key]
                        );
                        if ($ledgerId > 0) {
                            Database::execute('UPDATE arion_users SET points_balance = points_balance + ? WHERE id = ?', [$points, $arionUserId]);
                        }
                    }
                }
            }
        }
    }

    /** True when the ARION user has unlocked at least one achievement from another connected application. */
    public static function hasOtherAppAchievement(int $userId, int $currentAppDbId): bool
    {
        return (int) Database::value(
            'SELECT COUNT(*) FROM user_achievements ua JOIN achievements ac ON ac.id = ua.achievement_id
             WHERE ua.user_id = ? AND ac.application_id IS NOT NULL AND ac.application_id <> ?',
            [$userId, $currentAppDbId]
        ) > 0;
    }

    /**
     * Re-evaluate events that were ingested before an installation was linked to an ARION account.
     * Idempotent: unique achievement rows and ledger idempotency keys prevent duplicate awards.
     */
    public static function processInstallationEvents(array $app, int $arionUserId, int $installationId): void
    {
        $rows = Database::fetchAll(
            'SELECT event_uid, name, properties FROM events WHERE application_id = ? AND installation_id = ? ORDER BY id ASC LIMIT 2000',
            [(int) $app['id'], $installationId]
        );
        if ($rows === []) {
            return;
        }
        $events = [];
        foreach ($rows as $row) {
            $props = $row['properties'] !== null ? json_decode((string) $row['properties'], true) : [];
            $events[] = [
                'event_uid' => (string) $row['event_uid'],
                'name' => (string) $row['name'],
                'properties' => is_array($props) ? $props : [],
            ];
        }
        self::processEvents($app, $arionUserId, $events);
    }

    // ───────────────────────────── Achievements admin & queries ─────────────────────────────

    public static function formatAchievement(array $row, ?int $unlockedCount = null): array
    {
        $data = [
            'id' => (int) $row['id'],
            'application_id' => $row['application_id'] !== null ? (int) $row['application_id'] : null,
            'app_id' => $row['app_public_id'] ?? null,
            'app_name' => $row['app_name'] ?? null,
            'icon_url' => isset($row['app_public_id']) ? AppService::iconUrl(['app_id' => $row['app_public_id'], 'icon_path' => $row['icon_path'] ?? null]) : null,
            'code' => $row['code'],
            'name' => $row['name'],
            'description' => $row['description'],
            'icon' => $row['icon'],
            'points' => (int) $row['points'],
            'rule' => json_decode((string) $row['rule'], true) ?? [],
            'active' => (bool) $row['active'],
            'scope' => $row['application_id'] === null ? 'global' : 'application',
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
        ];
        if ($unlockedCount !== null) {
            $data['unlocked_count'] = $unlockedCount;
        }
        return $data;
    }

    public static function findAchievement(int $id): array
    {
        $row = Database::fetch(
            'SELECT ac.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path,
                    (SELECT COUNT(*) FROM user_achievements ua WHERE ua.achievement_id = ac.id) AS unlocked_count
             FROM achievements ac LEFT JOIN applications a ON a.id = ac.application_id WHERE ac.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('Achievement not found.', 'achievement_not_found');
        }
        return self::formatAchievement($row, (int) $row['unlocked_count']);
    }

    public static function listAchievements(?int $appDbId = null): array
    {
        $sql = 'SELECT ac.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path,
                       (SELECT COUNT(*) FROM user_achievements ua WHERE ua.achievement_id = ac.id) AS unlocked_count
                FROM achievements ac LEFT JOIN applications a ON a.id = ac.application_id';
        $params = [];
        if ($appDbId !== null) {
            $sql .= ' WHERE ac.application_id = ? OR ac.application_id IS NULL';
            $params[] = $appDbId;
        }
        $sql .= ' ORDER BY ac.scope_id ASC, ac.id DESC';
        return array_map(fn (array $r) => self::formatAchievement($r, (int) $r['unlocked_count']), Database::fetchAll($sql, $params));
    }

    private static function resolveScope(mixed $appRef): array
    {
        if ($appRef === null || $appRef === '' || $appRef === 0) {
            return [null, 0, null];
        }
        $app = is_numeric($appRef) ? Database::fetch('SELECT id, app_id FROM applications WHERE id = ?', [(int) $appRef]) : Database::fetch('SELECT id, app_id FROM applications WHERE app_id = ?', [(string) $appRef]);
        if (!$app) {
            throw ApiException::validation(['application_id' => ['Unknown application.']]);
        }
        return [(int) $app['id'], (int) $app['id'], $app['app_id']];
    }

    public static function createAchievement(array $data, int $ownerId, string $ipHash): array
    {
        $v = self::validateAchievementPayload($data, true);
        [$appDbId, $scopeId] = self::resolveScope($data['application_id'] ?? null);
        if (Database::fetch('SELECT id FROM achievements WHERE scope_id = ? AND code = ?', [$scopeId, $v['code']])) {
            throw ApiException::conflict('An achievement with this code already exists for this scope.', 'achievement_exists');
        }
        $id = Database::insert(
            'INSERT INTO achievements (application_id, scope_id, code, name, description, icon, points, rule, active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
            [$appDbId, $scopeId, $v['code'], $v['name'], $v['description'], $v['icon'], $v['points'], json_encode($v['rule'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $v['active'] ? 1 : 0]
        );
        AuditService::owner($ownerId, 'achievement.created', 'achievement', (string) $id, ['code' => $v['code'], 'scope_id' => $scopeId], $ipHash);
        return self::findAchievement($id);
    }

    public static function updateAchievement(array $ach, array $data, int $ownerId, string $ipHash): array
    {
        $merged = [
            'code' => $data['code'] ?? $ach['code'],
            'name' => $data['name'] ?? $ach['name'],
            'description' => $data['description'] ?? $ach['description'],
            'icon' => $data['icon'] ?? $ach['icon'],
            'points' => $data['points'] ?? $ach['points'],
            'rule' => $data['rule'] ?? $ach['rule'],
            'active' => $data['active'] ?? $ach['active'],
        ];
        $v = self::validateAchievementPayload($merged, true);
        $appRef = array_key_exists('application_id', $data) ? $data['application_id'] : $ach['application_id'];
        [$appDbId, $scopeId] = self::resolveScope($appRef);
        $dupe = Database::fetch('SELECT id FROM achievements WHERE scope_id = ? AND code = ? AND id <> ?', [$scopeId, $v['code'], $ach['id']]);
        if ($dupe) {
            throw ApiException::conflict('An achievement with this code already exists for this scope.', 'achievement_exists');
        }
        Database::execute(
            'UPDATE achievements SET application_id = ?, scope_id = ?, code = ?, name = ?, description = ?, icon = ?, points = ?, rule = ?, active = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$appDbId, $scopeId, $v['code'], $v['name'], $v['description'], $v['icon'], $v['points'], json_encode($v['rule'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $v['active'] ? 1 : 0, $ach['id']]
        );
        AuditService::owner($ownerId, 'achievement.updated', 'achievement', (string) $ach['id'], ['code' => $v['code']], $ipHash);
        return self::findAchievement((int) $ach['id']);
    }

    private static function validateAchievementPayload(array $data, bool $new): array
    {
        if (!is_string($data['code'] ?? null) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $data['code'])) {
            throw ApiException::validation(['code' => ['Code must be lowercase letters, numbers and underscores (2-64 chars).']]);
        }
        $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
        if ($name === '' || mb_strlen($name) > 120) {
            throw ApiException::validation(['name' => ['Name is required (max 120 chars).']]);
        }
        $desc = is_string($data['description'] ?? null) ? trim($data['description']) : '';
        if (mb_strlen($desc) > 500) {
            throw ApiException::validation(['description' => ['Description must be at most 500 characters.']]);
        }
        $icon = is_string($data['icon'] ?? null) && trim($data['icon']) !== '' ? trim($data['icon']) : 'trophy';
        if (mb_strlen($icon) > 64) {
            throw ApiException::validation(['icon' => ['Icon must be at most 64 characters.']]);
        }
        $points = $data['points'] ?? 0;
        if (is_bool($points) || !is_int($points) && !(is_string($points) && preg_match('/^-?\d+$/', $points))) {
            throw ApiException::validation(['points' => ['Points must be an integer.']]);
        }
        $points = (int) $points;
        if ($points < -100000 || $points > 100000) {
            throw ApiException::validation(['points' => ['Points must be between -100000 and 100000.']]);
        }
        $rule = self::normalizeRule($data['rule'] ?? null, true);
        $active = $data['active'] ?? true;
        if (!is_bool($active)) {
            throw ApiException::validation(['active' => ['Active must be a boolean.']]);
        }
        return ['code' => $data['code'], 'name' => $name, 'description' => $desc, 'icon' => $icon, 'points' => $points, 'rule' => $rule, 'active' => $active];
    }

    public static function deleteAchievement(array $ach, int $ownerId, string $ipHash): void
    {
        Database::execute('DELETE FROM achievements WHERE id = ?', [$ach['id']]);
        AuditService::owner($ownerId, 'achievement.deleted', 'achievement', (string) $ach['id'], ['code' => $ach['code'], 'name' => $ach['name']], $ipHash);
    }

    // ───────────────────────────── Point rules admin ─────────────────────────────

    public static function formatPointRule(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'application_id' => $row['application_id'] !== null ? (int) $row['application_id'] : null,
            'app_id' => $row['app_public_id'] ?? null,
            'app_name' => $row['app_name'] ?? null,
            'code' => $row['code'],
            'description' => $row['description'],
            'event' => $row['event'],
            'conditions' => $row['conditions'] !== null ? json_decode((string) $row['conditions'], true) : null,
            'points' => (int) $row['points'],
            'daily_limit' => $row['daily_limit'] !== null ? (int) $row['daily_limit'] : null,
            'active' => (bool) $row['active'],
            'scope' => $row['application_id'] === null ? 'global' : 'application',
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
        ];
    }

    public static function findPointRule(int $id): array
    {
        $row = Database::fetch('SELECT pr.*, a.app_id AS app_public_id, a.name AS app_name FROM point_rules pr LEFT JOIN applications a ON a.id = pr.application_id WHERE pr.id = ?', [$id]);
        if (!$row) {
            throw ApiException::notFound('Point rule not found.', 'point_rule_not_found');
        }
        return self::formatPointRule($row);
    }

    public static function listPointRules(): array
    {
        $rows = Database::fetchAll('SELECT pr.*, a.app_id AS app_public_id, a.name AS app_name FROM point_rules pr LEFT JOIN applications a ON a.id = pr.application_id ORDER BY pr.scope_id ASC, pr.id DESC');
        return array_map(fn (array $r) => self::formatPointRule($r), $rows);
    }

    private static function validatePointRulePayload(array $data): array
    {
        if (!is_string($data['code'] ?? null) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $data['code'])) {
            throw ApiException::validation(['code' => ['Code must be lowercase letters, numbers and underscores.']]);
        }
        $event = $data['event'] ?? ($data['rule']['event'] ?? null);
        $ruleInput = ['event' => $event];
        if (is_array($data['rule'] ?? null)) {
            $ruleInput = array_merge($ruleInput, $data['rule']);
        }
        foreach (['property', 'operator', 'value'] as $k) {
            if (array_key_exists($k, $data)) {
                $ruleInput[$k] = $data[$k];
            }
        }
        $rule = self::normalizeRule($ruleInput, false);
        $points = $data['points'] ?? null;
        if (is_bool($points) || !is_int($points) && !(is_string($points) && preg_match('/^\d+$/', $points))) {
            throw ApiException::validation(['points' => ['Points must be a positive integer.']]);
        }
        $points = (int) $points;
        if ($points < 1 || $points > 100000) {
            throw ApiException::validation(['points' => ['Points must be between 1 and 100000.']]);
        }
        $daily = $data['daily_limit'] ?? null;
        if ($daily !== null && $daily !== '' && (!is_int($daily) && !(is_string($daily) && ctype_digit($daily)) || (int) $daily < 1 || (int) $daily > 10000)) {
            throw ApiException::validation(['daily_limit' => ['Daily limit must be between 1 and 10000, or null.']]);
        }
        $daily = ($daily === null || $daily === '') ? null : (int) $daily;
        $desc = is_string($data['description'] ?? null) ? trim($data['description']) : '';
        if (mb_strlen($desc) > 255) {
            throw ApiException::validation(['description' => ['Description must be at most 255 characters.']]);
        }
        $active = $data['active'] ?? true;
        if (!is_bool($active)) {
            throw ApiException::validation(['active' => ['Active must be a boolean.']]);
        }
        $conditions = ['event' => $rule['event'], 'count' => 1];
        foreach (['property', 'operator', 'value'] as $k) {
            if (array_key_exists($k, $rule)) {
                $conditions[$k] = $rule[$k];
            }
        }
        return ['code' => $data['code'], 'description' => $desc ?: ('Points for ' . $rule['event']), 'event' => $rule['event'], 'conditions' => $conditions, 'points' => $points, 'daily_limit' => $daily, 'active' => $active];
    }

    public static function createPointRule(array $data, int $ownerId, string $ipHash): array
    {
        $v = self::validatePointRulePayload($data);
        [$appDbId, $scopeId] = self::resolveScope($data['application_id'] ?? null);
        if (Database::fetch('SELECT id FROM point_rules WHERE scope_id = ? AND code = ?', [$scopeId, $v['code']])) {
            throw ApiException::conflict('A point rule with this code already exists for this scope.', 'point_rule_exists');
        }
        $id = Database::insert(
            'INSERT INTO point_rules (application_id, scope_id, code, description, event, conditions, points, daily_limit, active, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
            [$appDbId, $scopeId, $v['code'], $v['description'], $v['event'], json_encode($v['conditions'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $v['points'], $v['daily_limit'], $v['active'] ? 1 : 0]
        );
        AuditService::owner($ownerId, 'point_rule.created', 'point_rule', (string) $id, ['code' => $v['code']], $ipHash);
        return self::findPointRule($id);
    }

    public static function updatePointRule(array $rule, array $data, int $ownerId, string $ipHash): array
    {
        $merged = [
            'code' => $data['code'] ?? $rule['code'],
            'description' => $data['description'] ?? $rule['description'],
            'event' => $data['event'] ?? $rule['event'],
            'points' => $data['points'] ?? $rule['points'],
            'daily_limit' => array_key_exists('daily_limit', $data) ? $data['daily_limit'] : $rule['daily_limit'],
            'active' => $data['active'] ?? $rule['active'],
        ];
        if (array_key_exists('conditions', $data) && is_array($data['conditions'])) {
            $merged['rule'] = $data['conditions'];
        }
        foreach (['property', 'operator', 'value'] as $k) {
            if (array_key_exists($k, $data)) {
                $merged[$k] = $data[$k];
            }
        }
        $v = self::validatePointRulePayload($merged);
        $appRef = array_key_exists('application_id', $data) ? $data['application_id'] : $rule['application_id'];
        [$appDbId, $scopeId] = self::resolveScope($appRef);
        $dupe = Database::fetch('SELECT id FROM point_rules WHERE scope_id = ? AND code = ? AND id <> ?', [$scopeId, $v['code'], $rule['id']]);
        if ($dupe) {
            throw ApiException::conflict('A point rule with this code already exists for this scope.', 'point_rule_exists');
        }
        Database::execute(
            'UPDATE point_rules SET application_id = ?, scope_id = ?, code = ?, description = ?, event = ?, conditions = ?, points = ?, daily_limit = ?, active = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$appDbId, $scopeId, $v['code'], $v['description'], $v['event'], json_encode($v['conditions'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $v['points'], $v['daily_limit'], $v['active'] ? 1 : 0, $rule['id']]
        );
        AuditService::owner($ownerId, 'point_rule.updated', 'point_rule', (string) $rule['id'], ['code' => $v['code']], $ipHash);
        return self::findPointRule((int) $rule['id']);
    }

    public static function deletePointRule(array $rule, int $ownerId, string $ipHash): void
    {
        Database::execute('DELETE FROM point_rules WHERE id = ?', [$rule['id']]);
        AuditService::owner($ownerId, 'point_rule.deleted', 'point_rule', (string) $rule['id'], ['code' => $rule['code']], $ipHash);
    }

    // ───────────────────────────── User achievements & points ─────────────────────────────

    public static function userAchievements(array $user, ?string $appFilter = null): array
    {
        $userId = (int) $user['id'];
        $filterAppDb = null;
        if ($appFilter !== null && $appFilter !== '') {
            $app = AppService::findRaw($appFilter);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $filterAppDb = (int) $app['id'];
        }
        $connectedApps = array_map('intval', array_column(Database::fetchAll("SELECT application_id FROM user_app_connections WHERE user_id = ? AND status = 'connected'", [$userId]), 'application_id'));
        $unlockedRows = Database::fetchAll('SELECT * FROM user_achievements WHERE user_id = ?', [$userId]);
        $unlockedMap = [];
        foreach ($unlockedRows as $u) {
            $unlockedMap[(int) $u['achievement_id']] = $u;
        }
        $featuredMap = [];
        foreach (Database::fetchAll('SELECT achievement_id, position FROM user_featured_achievements WHERE user_id = ? ORDER BY position ASC', [$userId]) as $fr) {
            $featuredMap[(int) $fr['achievement_id']] = (int) $fr['position'];
        }
        $rows = Database::fetchAll(
            'SELECT ac.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path FROM achievements ac LEFT JOIN applications a ON a.id = ac.application_id WHERE ac.active = 1 ORDER BY ac.scope_id ASC, ac.id ASC'
        );
        $items = [];
        foreach ($rows as $row) {
            $achId = (int) $row['id'];
            $appDbId = $row['application_id'] !== null ? (int) $row['application_id'] : null;
            $isUnlocked = isset($unlockedMap[$achId]);
            if ($filterAppDb !== null) {
                if ($appDbId !== null && $appDbId !== $filterAppDb) {
                    continue;
                }
                if ($appDbId === null && !$isUnlocked) {
                    continue;
                }
            }
            if ($appDbId !== null && !$isUnlocked && !in_array($appDbId, $connectedApps, true)) {
                continue;
            }
            $rule = json_decode((string) $row['rule'], true) ?: [];
            $target = max(1, (int) ($rule['count'] ?? 1));
            if ($isUnlocked) {
                $current = (int) $unlockedMap[$achId]['progress_current'];
                $unlockedAt = $unlockedMap[$achId]['unlocked_at'];
            } else {
                $current = $appDbId !== null ? self::countMatchingEvents($appDbId, $userId, $rule) : 0;
                $unlockedAt = null;
            }
            $items[] = [
                'id' => $achId,
                'code' => $row['code'],
                'name' => $row['name'],
                'description' => $row['description'],
                'icon' => $row['icon'],
                'points' => (int) $row['points'],
                'scope' => $appDbId === null ? 'global' : 'application',
                'app_id' => $row['app_public_id'],
                'app_name' => $row['app_name'],
                'rule' => $rule,
                'unlocked' => $isUnlocked,
                'unlocked_at' => $unlockedAt,
                'featured' => array_key_exists($achId, $featuredMap),
                'featured_position' => $featuredMap[$achId] ?? null,
                'progress' => ['current' => $isUnlocked ? min($current, $target) : min($current, $target), 'target' => $target],
            ];
        }
        usort($items, function (array $a, array $b): int {
            if ($a['unlocked'] !== $b['unlocked']) {
                return $a['unlocked'] ? -1 : 1;
            }
            if ($a['unlocked']) {
                return strcmp((string) $b['unlocked_at'], (string) $a['unlocked_at']);
            }
            return $b['progress']['current'] <=> $a['progress']['current'];
        });
        return $items;
    }

    /** Replace the achievements a user showcases on their profile (max 5, unlocked only). */
    public static function setFeaturedAchievements(array $user, mixed $input): array
    {
        $ids = is_array($input) ? ($input['achievement_ids'] ?? null) : null;
        if ($ids === null && is_array($input) && array_is_list($input)) {
            $ids = $input;
        }
        if (!is_array($ids) || !array_is_list($ids)) {
            throw ApiException::validation(['achievement_ids' => ['achievement_ids must be a list of achievement ids.']]);
        }
        if (count($ids) > 5) {
            throw ApiException::validation(['achievement_ids' => ['You can feature at most 5 achievements.']]);
        }
        $clean = [];
        foreach ($ids as $id) {
            if (is_string($id) && ctype_digit($id)) {
                $id = (int) $id;
            }
            if (!is_int($id) || $id <= 0) {
                throw ApiException::validation(['achievement_ids' => ['Each achievement id must be a positive integer.']]);
            }
            if (!in_array($id, $clean, true)) {
                $clean[] = $id;
            }
        }
        $userId = (int) $user['id'];
        if ($clean !== []) {
            $ph = Database::placeholders($clean);
            $rows = Database::fetchAll(
                "SELECT ua.achievement_id FROM user_achievements ua JOIN achievements ac ON ac.id = ua.achievement_id
                 WHERE ua.user_id = ? AND ua.achievement_id IN ($ph) AND ac.active = 1",
                array_merge([$userId], $clean)
            );
            $unlockedIds = array_map('intval', array_column($rows, 'achievement_id'));
            foreach ($clean as $id) {
                if (!in_array($id, $unlockedIds, true)) {
                    throw ApiException::validation(['achievement_ids' => ['Only unlocked achievements can be featured.']]);
                }
            }
        }
        Database::transaction(function () use ($userId, $clean): void {
            Database::execute('DELETE FROM user_featured_achievements WHERE user_id = ?', [$userId]);
            foreach ($clean as $position => $achievementId) {
                Database::execute(
                    'INSERT INTO user_featured_achievements (user_id, achievement_id, position, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())',
                    [$userId, $achievementId, $position]
                );
            }
        });
        return self::userAchievements($user);
    }

    public static function pointsSummary(array $user, int $historyLimit = 50): array
    {
        $userId = (int) $user['id'];
        $balance = (int) (Database::value('SELECT COALESCE(SUM(points), 0) FROM points_ledger WHERE user_id = ?', [$userId]) ?? 0);
        $earned = (int) (Database::value('SELECT COALESCE(SUM(points), 0) FROM points_ledger WHERE user_id = ? AND points > 0', [$userId]) ?? 0);
        $history = Database::fetchAll(
            'SELECT p.id, p.points, p.reason, p.source_type, p.created_at, a.app_id AS app_public_id, a.name AS app_name, a.icon_path
             FROM points_ledger p LEFT JOIN applications a ON a.id = p.application_id WHERE p.user_id = ? ORDER BY p.id DESC LIMIT ' . max(1, min(200, $historyLimit)),
            [$userId]
        );
        return [
            'balance' => $balance,
            'lifetime_earned' => $earned,
            'history' => array_map(fn (array $h) => [
                'id' => (int) $h['id'],
                'points' => (int) $h['points'],
                'reason' => $h['reason'],
                'source_type' => $h['source_type'],
                'app_id' => $h['app_public_id'],
                'app_name' => $h['app_name'],
                'icon_url' => $h['app_public_id'] ? AppService::iconUrl(['app_id' => $h['app_public_id'], 'icon_path' => $h['icon_path']]) : null,
                'created_at' => $h['created_at'],
            ], $history),
        ];
    }

    public static function adjustPoints(array $user, int $points, string $reason, int $ownerId, string $ipHash): array
    {
        if ($points === 0 || $points < -1000000 || $points > 1000000) {
            throw ApiException::validation(['points' => ['Points adjustment must be a non-zero integer within ±1,000,000.']]);
        }
        $reason = trim($reason);
        if (mb_strlen($reason) < 3 || mb_strlen($reason) > 160) {
            throw ApiException::validation(['reason' => ['Reason must be between 3 and 160 characters.']]);
        }
        Database::transaction(function () use ($user, $points, $reason, $ownerId, $ipHash): void {
            $key = 'adjust:' . bin2hex(random_bytes(12));
            Database::execute(
                'INSERT INTO points_ledger (user_id, application_id, points, reason, source_type, source_id, idempotency_key, created_at)
                 VALUES (?, NULL, ?, ?, "adjustment", ?, ?, UTC_TIMESTAMP())',
                [$user['id'], $points, $reason, (string) $ownerId, $key]
            );
            Database::execute('UPDATE arion_users SET points_balance = points_balance + ? WHERE id = ?', [$points, $user['id']]);
            AuditService::owner($ownerId, 'points.adjusted', 'arion_user', $user['public_id'], ['points' => $points, 'reason' => $reason], $ipHash);
        });
        return self::pointsSummary(IdentityService::requireById((int) $user['id']), 20);
    }

    public static function ledger(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['user_id'])) {
            $user = IdentityService::findByPublicId((string) $filters['user_id']);
            if (!$user) {
                throw ApiException::validation(['user_id' => ['Unknown ARION user.']]);
            }
            $where[] = 'p.user_id = ?';
            $params[] = $user['id'];
        }
        if (!empty($filters['app_id'])) {
            $app = AppService::findRaw((string) $filters['app_id']);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'p.application_id = ?';
            $params[] = $app['id'];
        }
        if (!empty($filters['source_type']) && in_array($filters['source_type'], ['achievement', 'rule', 'adjustment', 'redemption'], true)) {
            $where[] = 'p.source_type = ?';
            $params[] = $filters['source_type'];
        }
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM points_ledger p WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT p.id, p.points, p.reason, p.source_type, p.source_id, p.created_at, u.public_id AS user_public_id, u.username, u.display_name,
                    a.app_id AS app_public_id, a.name AS app_name, a.icon_path
             FROM points_ledger p JOIN arion_users u ON u.id = p.user_id LEFT JOIN applications a ON a.id = p.application_id
             WHERE {$whereSql} ORDER BY p.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'user_id' => $r['user_public_id'],
            'username' => $r['username'],
            'display_name' => $r['display_name'],
            'app_id' => $r['app_public_id'],
            'app_name' => $r['app_name'],
            'icon_url' => $r['app_public_id'] ? AppService::iconUrl(['app_id' => $r['app_public_id'], 'icon_path' => $r['icon_path']]) : null,
            'points' => (int) $r['points'],
            'reason' => $r['reason'],
            'source_type' => $r['source_type'],
            'created_at' => $r['created_at'],
        ], $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    // ───────────────────────────── Leaderboard ─────────────────────────────

    public static function leaderboard(string $period = 'global', ?string $appPublicId = null, int $limit = 50): array
    {
        if (!in_array($period, ['global', 'weekly', 'monthly'], true)) {
            throw ApiException::validation(['period' => ['Period must be global, weekly or monthly.']]);
        }
        $enabled = (bool) Settings::get('gamification.leaderboard_enabled', true);
        $limit = max(1, min(100, $limit));
        if (!$enabled) {
            return ['enabled' => false, 'period' => $period, 'app_id' => null, 'items' => []];
        }
        $appDbId = null;
        if ($appPublicId !== null && $appPublicId !== '') {
            $appDbId = (int) AppService::requireRaw($appPublicId)['id'];
        }
        $optInSql = "JSON_UNQUOTE(JSON_EXTRACT(u.privacy, '$.leaderboard_opt_in')) IN ('true','1')";
        $publicProfileSql = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(u.privacy, '$.public_profile')), 'true') IN ('true','1')";
        if ($period === 'global') {
            if ($appDbId === null) {
                $rows = Database::fetchAll(
                    "SELECT u.public_id, u.username, u.display_name, u.avatar_path, u.first_name, u.last_name, u.points_balance AS points, {$publicProfileSql} AS public_profile
                     FROM arion_users u WHERE u.status = 'active' AND {$optInSql} AND u.points_balance > 0
                     ORDER BY u.points_balance DESC, u.id ASC LIMIT {$limit}"
                );
            } else {
                $rows = Database::fetchAll(
                    "SELECT u.public_id, u.username, u.display_name, u.avatar_path, u.first_name, u.last_name, COALESCE(SUM(p.points), 0) AS points, {$publicProfileSql} AS public_profile
                     FROM points_ledger p JOIN arion_users u ON u.id = p.user_id
                     WHERE p.application_id = ? AND u.status = 'active' AND {$optInSql}
                     GROUP BY u.id HAVING points > 0 ORDER BY points DESC, u.id ASC LIMIT {$limit}",
                    [$appDbId]
                );
            }
        } else {
            $days = $period === 'weekly' ? 7 : 30;
            $params = [$days];
            $appSql = '';
            if ($appDbId !== null) {
                $appSql = ' AND p.application_id = ?';
                $params[] = $appDbId;
            }
            $rows = Database::fetchAll(
                "SELECT u.public_id, u.username, u.display_name, u.avatar_path, u.first_name, u.last_name, COALESCE(SUM(p.points), 0) AS points, {$publicProfileSql} AS public_profile
                 FROM points_ledger p JOIN arion_users u ON u.id = p.user_id
                 WHERE p.created_at >= (UTC_TIMESTAMP() - INTERVAL ? DAY) AND u.status = 'active' AND {$optInSql}{$appSql}
                 GROUP BY u.id HAVING points > 0 ORDER BY points DESC, u.id ASC LIMIT {$limit}",
                $params
            );
        }
        $items = [];
        foreach ($rows as $i => $r) {
            $items[] = [
                'rank' => $i + 1,
                'user_id' => $r['public_id'],
                'display_name' => $r['display_name'] !== '' ? $r['display_name'] : trim($r['first_name'] . ' ' . $r['last_name']),
                'username' => (bool) $r['public_profile'] ? $r['username'] : null,
                'avatar_url' => IdentityService::avatarUrl($r),
                'points' => (int) $r['points'],
            ];
        }
        return ['enabled' => true, 'period' => $period, 'app_id' => $appPublicId, 'items' => $items];
    }

    public static function snapshotLeaderboards(): int
    {
        $count = 0;
        foreach (['global', 'weekly', 'monthly'] as $period) {
            $data = self::leaderboard($period, null, 100);
            $payload = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            Database::execute(
                'INSERT INTO leaderboard_snapshots (period, scope_key, payload, generated_at) VALUES (?, "global", ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE payload = VALUES(payload), generated_at = UTC_TIMESTAMP()',
                [$period, $payload]
            );
            $count++;
        }
        return $count;
    }

    public static function snapshots(): array
    {
        $rows = Database::fetchAll('SELECT id, period, scope_key, payload, generated_at FROM leaderboard_snapshots ORDER BY generated_at DESC, id DESC LIMIT 12');
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'], 'period' => $r['period'], 'scope_key' => $r['scope_key'],
            'payload' => json_decode((string) $r['payload'], true), 'generated_at' => $r['generated_at'],
        ], $rows);
    }
}
