<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;

/**
 * App-scoped, local-first cloud synchronization for signed-in ARION users.
 *
 * Every item belongs to (application, ARION user, collection, item_id). Stable
 * item ids make pushes idempotent; per-user revisions allow incremental pulls.
 * Conflicts are resolved last-write-wins using the client entity timestamp,
 * and rejected incoming changes are returned so the device can converge.
 */
final class CloudSyncService
{
    public const MAX_CHANGES_PER_REQUEST = 100;
    public const MAX_ITEMS_PER_USER = 5000;
    public const MAX_ITEM_BYTES = 65536;

    public static function sync(array $app, array $user, array $input): array
    {
        $since = $input['since'] ?? 0;
        if (is_string($since) && ctype_digit($since)) {
            $since = (int) $since;
        }
        if (!is_int($since) || $since < 0) {
            throw ApiException::validation(['since' => ['since must be a non-negative integer revision.']]);
        }
        $changesInput = $input['changes'] ?? [];
        if (!is_array($changesInput) || !array_is_list($changesInput)) {
            throw ApiException::validation(['changes' => ['changes must be a list.']]);
        }
        if (count($changesInput) > self::MAX_CHANGES_PER_REQUEST) {
            throw ApiException::validation(['changes' => ['At most ' . self::MAX_CHANGES_PER_REQUEST . ' changes are allowed per request.']]);
        }
        $changes = [];
        foreach ($changesInput as $index => $raw) {
            $changes[] = self::validateChange($raw, $index);
        }

        $appDbId = (int) $app['id'];
        $userId = (int) $user['id'];

        return Database::transaction(function () use ($appDbId, $userId, $since, $changes): array {
            Database::execute(
                'INSERT IGNORE INTO cloud_sync_users (application_id, user_id, revision) VALUES (?, ?, 0)',
                [$appDbId, $userId]
            );
            $state = Database::fetch(
                'SELECT revision FROM cloud_sync_users WHERE application_id = ? AND user_id = ? FOR UPDATE',
                [$appDbId, $userId]
            );
            $currentRevision = (int) ($state['revision'] ?? 0);
            $existingCount = (int) Database::value(
                'SELECT COUNT(*) FROM cloud_sync_items WHERE application_id = ? AND user_id = ?',
                [$appDbId, $userId]
            );

            $applied = [];
            $conflicts = [];
            $newItems = 0;
            foreach ($changes as $change) {
                $existing = Database::fetch(
                    'SELECT * FROM cloud_sync_items WHERE application_id = ? AND user_id = ? AND collection = ? AND item_id = ?',
                    [$appDbId, $userId, $change['collection'], $change['item_id']]
                );
                if ($existing) {
                    $existingUpdated = (int) $existing['client_updated_at'];
                    $samePayload = $change['deleted']
                        ? ((bool) $existing['deleted'] === true)
                        : ((bool) $existing['deleted'] === false && (string) $existing['data'] === (string) $change['data_json']);
                    if ($existingUpdated === $change['updated_at'] && $samePayload) {
                        // Idempotent replay: nothing to change.
                        continue;
                    }
                    if ($existingUpdated > $change['updated_at']) {
                        $conflicts[] = self::formatItem($existing);
                        continue;
                    }
                } else {
                    $newItems++;
                }
                $applied[] = [$change, $existing !== null];
            }

            if ($existingCount + $newItems > self::MAX_ITEMS_PER_USER) {
                throw new ApiException(409, 'cloud_sync_limit', 'Cloud storage limit reached for this account.');
            }

            $newRevision = $currentRevision;
            if ($applied !== []) {
                $newRevision = $currentRevision + 1;
                Database::execute(
                    'UPDATE cloud_sync_users SET revision = ?, updated_at = UTC_TIMESTAMP(3) WHERE application_id = ? AND user_id = ?',
                    [$newRevision, $appDbId, $userId]
                );
                foreach ($applied as [$change, $exists]) {
                    $dataJson = $change['deleted'] ? null : $change['data_json'];
                    if ($exists) {
                        Database::execute(
                            'UPDATE cloud_sync_items SET data = ?, deleted = ?, client_updated_at = ?, revision = ?, updated_at = UTC_TIMESTAMP(3)
                             WHERE application_id = ? AND user_id = ? AND collection = ? AND item_id = ?',
                            [$dataJson, $change['deleted'] ? 1 : 0, $change['updated_at'], $newRevision, $appDbId, $userId, $change['collection'], $change['item_id']]
                        );
                    } else {
                        Database::execute(
                            'INSERT INTO cloud_sync_items (application_id, user_id, collection, item_id, data, deleted, client_updated_at, revision, created_at, updated_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))',
                            [$appDbId, $userId, $change['collection'], $change['item_id'], $dataJson, $change['deleted'] ? 1 : 0, $change['updated_at'], $newRevision]
                        );
                    }
                }
            }

            $sql = 'SELECT * FROM cloud_sync_items WHERE application_id = ? AND user_id = ? AND revision > ?';
            $params = [$appDbId, $userId, $since];
            if ($since === 0) {
                $sql .= ' AND deleted = 0';
            }
            $sql .= ' ORDER BY revision ASC, id ASC LIMIT ' . self::MAX_ITEMS_PER_USER;
            $items = array_map([self::class, 'formatItem'], Database::fetchAll($sql, $params));
            $seen = [];
            foreach ($items as $item) {
                $seen[$item['collection'] . '|' . $item['item_id']] = true;
            }
            foreach ($conflicts as $conflict) {
                $key = $conflict['collection'] . '|' . $conflict['item_id'];
                if (!isset($seen[$key])) {
                    $items[] = $conflict;
                    $seen[$key] = true;
                }
            }

            return [
                'revision' => $newRevision,
                'applied' => count($applied),
                'items' => $items,
                'conflicts' => $conflicts,
            ];
        });
    }

    private static function validateChange(mixed $raw, int $index): array
    {
        $prefix = "changes.{$index}";
        if (!is_array($raw)) {
            throw ApiException::validation([$prefix => ['Each change must be an object.']]);
        }
        $collection = $raw['collection'] ?? null;
        if (!is_string($collection) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $collection)) {
            throw ApiException::validation(["{$prefix}.collection" => ['collection must be lower_snake_case (2-64 chars).']]);
        }
        $itemId = $raw['item_id'] ?? null;
        if (!is_string($itemId) || !preg_match('/^[A-Za-z0-9._:-]{1,128}$/', $itemId)) {
            throw ApiException::validation(["{$prefix}.item_id" => ['item_id must be 1-128 chars of letters, numbers, dot, underscore, colon or dash.']]);
        }
        $deleted = $raw['deleted'] ?? false;
        if (!is_bool($deleted)) {
            throw ApiException::validation(["{$prefix}.deleted" => ['deleted must be a boolean.']]);
        }
        $updatedAt = $raw['updated_at'] ?? null;
        if (is_string($updatedAt) && preg_match('/^\d+$/', $updatedAt)) {
            $updatedAt = (int) $updatedAt;
        }
        if (is_float($updatedAt) && floor($updatedAt) === $updatedAt) {
            $updatedAt = (int) $updatedAt;
        }
        if (!is_int($updatedAt) || $updatedAt < 1 || $updatedAt > 4102444800000) {
            throw ApiException::validation(["{$prefix}.updated_at" => ['updated_at must be a positive millisecond timestamp.']]);
        }
        $dataJson = null;
        if (!$deleted) {
            if (!array_key_exists('data', $raw) || $raw['data'] === null) {
                throw ApiException::validation(["{$prefix}.data" => ['data is required for non-deleted items.']]);
            }
            $encoded = json_encode($raw['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($encoded === false) {
                throw ApiException::validation(["{$prefix}.data" => ['data must be valid JSON.']]);
            }
            if (strlen($encoded) > self::MAX_ITEM_BYTES) {
                throw ApiException::validation(["{$prefix}.data" => ['Each item must be at most ' . self::MAX_ITEM_BYTES . ' bytes.']]);
            }
            $dataJson = $encoded;
        }
        return [
            'collection' => $collection,
            'item_id' => $itemId,
            'deleted' => $deleted,
            'updated_at' => $updatedAt,
            'data_json' => $dataJson,
        ];
    }

    private static function formatItem(array $row): array
    {
        $deleted = (bool) $row['deleted'];
        $data = null;
        if (!$deleted && $row['data'] !== null) {
            $decoded = json_decode((string) $row['data'], true);
            $data = $decoded !== null ? $decoded : json_decode((string) $row['data']);
        }
        return [
            'collection' => (string) $row['collection'],
            'item_id' => (string) $row['item_id'],
            'data' => $data,
            'deleted' => $deleted,
            'updated_at' => (int) $row['client_updated_at'],
            'revision' => (int) $row['revision'],
        ];
    }
}
