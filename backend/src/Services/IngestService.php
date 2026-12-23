<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Settings;
use Arion\Core\Validator;

final class IngestService
{
    private const UID_PATTERN = '/^[A-Za-z0-9._:-]{6,80}$/';

    public static function connect(array $app, array $payload, ?string $ipHash = null): array
    {
        $v = Validator::validate($payload, [
            'installation_id' => 'required|string|min:6|max:80',
            'sdk_version' => 'required|string|max:32',
            'app_version' => 'nullable|string|max:40',
            'platform' => 'nullable|string|max:20',
            'os_version' => 'nullable|string|max:40',
            'device_model' => 'nullable|string|max:80',
            'locale' => 'nullable|string|max:20',
            'modules' => 'nullable|array',
        ]);
        self::assertUid($v['installation_id'], 'installation_id');
        if (!preg_match('/^[0-9A-Za-z.+_-]{1,32}$/', $v['sdk_version'])) {
            throw ApiException::validation(['sdk_version' => ['sdk_version has an invalid format.']]);
        }
        $reportedModules = [];
        foreach (($v['modules'] ?? []) as $module) {
            if (is_string($module) && array_key_exists($module, AppService::MODULES)) {
                $reportedModules[] = $module;
            }
        }
        $reportedModules = array_values(array_unique($reportedModules));
        $platform = $v['platform'] ?? 'android';
        $appVersion = $v['app_version'] ?? null;

        $result = Database::transaction(function () use ($app, $v, $reportedModules, $platform, $appVersion, $ipHash): array {
            $existing = Database::fetch(
                'SELECT * FROM installations WHERE application_id = ? AND installation_uid = ?',
                [$app['id'], $v['installation_id']]
            );
            $isNew = $existing === null;
            if ($existing) {
                Database::execute(
                    'UPDATE installations SET last_seen_at = UTC_TIMESTAMP(), app_version = COALESCE(?, app_version), sdk_version = ?,
                        platform = ?, os_version = COALESCE(?, os_version), device_model = COALESCE(?, device_model), locale = COALESCE(?, locale),
                        updated_at = UTC_TIMESTAMP()
                     WHERE id = ?',
                    [
                        $appVersion, $v['sdk_version'], $platform, $v['os_version'] ?? null, $v['device_model'] ?? null, $v['locale'] ?? null,
                        $existing['id'],
                    ]
                );
                $installation = Database::fetch('SELECT * FROM installations WHERE id = ?', [$existing['id']]);
            } else {
                $id = Database::insert(
                    'INSERT INTO installations (application_id, installation_uid, first_seen_at, last_seen_at, first_app_version, app_version, sdk_version,
                        platform, os_version, device_model, locale, created_at, updated_at)
                     VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                    [
                        $app['id'], $v['installation_id'], $appVersion, $appVersion, $v['sdk_version'], $platform,
                        $v['os_version'] ?? null, $v['device_model'] ?? null, $v['locale'] ?? null,
                    ]
                );
                $installation = Database::fetch('SELECT * FROM installations WHERE id = ?', [$id]);
            }

            Database::execute(
                'INSERT INTO sdk_connections (application_id, installation_uid, sdk_version, app_version, platform, os_version, device_model, locale, modules, connected_at, last_seen_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE sdk_version = VALUES(sdk_version), app_version = VALUES(app_version), platform = VALUES(platform),
                    os_version = VALUES(os_version), device_model = VALUES(device_model), locale = VALUES(locale), modules = VALUES(modules),
                    last_seen_at = UTC_TIMESTAMP()',
                [
                    $app['id'], $v['installation_id'], $v['sdk_version'], $appVersion, $platform, $v['os_version'] ?? null,
                    $v['device_model'] ?? null, $v['locale'] ?? null, json_encode($reportedModules),
                ]
            );

            $wasFirstEver = $app['first_connected_at'] === null;
            Database::execute(
                'UPDATE applications SET sdk_version = ?, last_connected_at = UTC_TIMESTAMP(),
                    first_connected_at = COALESCE(first_connected_at, UTC_TIMESTAMP()), updated_at = UTC_TIMESTAMP()
                 WHERE id = ?',
                [$v['sdk_version'], $app['id']]
            );
            if ($appVersion !== null) {
                self::syncVersion((int) $app['id'], $appVersion, $v['sdk_version']);
            }
            if ($wasFirstEver) {
                AuditService::application((int) $app['id'], 'sdk.connected', 'application', $app['app_id'], ['sdk_version' => $v['sdk_version'], 'app_version' => $appVersion], $ipHash);
                NotificationService::create(
                    'sdk_connected',
                    'success',
                    'SDK connected',
                    "{$app['name']} initialized ARION SDK v{$v['sdk_version']}.",
                    '/owner/apps/detail/?id=' . $app['app_id'],
                    'on_sdk_connect'
                );
            }
            return ['installation' => $installation, 'is_new' => $isNew];
        });

        $flags = AppService::moduleFlags((int) $app['id']);
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        $minSdk = $config['config']->min_sdk_version ?? '1.0.0';
        $client = OAuthService::ensureClientForApp($app);
        $identityLoginEnabled = ($config['config']->identity_login_enabled ?? true) !== false;
        return [
            'app' => [
                'app_id' => $app['app_id'],
                'name' => $app['name'],
                'package_name' => $app['package_name'],
                'current_version' => $app['current_version'],
            ],
            'modules' => $flags,
            'oauth' => [
                'enabled' => $client['status'] === 'active' && $identityLoginEnabled,
                'client_id' => $client['client_id'],
                'redirect_uris' => $client['redirect_uris'],
                'allowed_scopes' => $client['allowed_scopes'],
                'issuer' => OAuthService::issuer(),
            ],
            'config_version' => $config['version'],
            'refresh_interval_seconds' => (int) ($config['config']->refresh_interval_seconds ?? 900),
            'sdk' => [
                'minimum_version' => $minSdk,
                'server_sdk_version' => AppService::currentSdkVersion(),
            ],
            'installation' => [
                'is_new' => $result['is_new'],
                'external_user_id' => $result['installation']['external_user_id'] ?? null,
                'session_count' => (int) ($result['installation']['session_count'] ?? 0),
            ],
            'server_time' => gmdate('c'),
        ];
    }

    private static function assertUid(string $value, string $field): void
    {
        if (!preg_match(self::UID_PATTERN, $value)) {
            throw ApiException::validation([$field => ['Must be 6-80 characters of letters, numbers, dot, colon, underscore or dash.']]);
        }
    }

    private static function syncVersion(int $appDbId, string $version, ?string $sdkVersion): void
    {
        $count = (int) Database::value(
            'SELECT COUNT(*) FROM installations WHERE application_id = ? AND app_version = ?',
            [$appDbId, $version]
        );
        Database::execute(
            'INSERT INTO application_versions (application_id, version, sdk_version, platform, first_seen_at, last_seen_at, installations_count)
             VALUES (?, ?, ?, "android", UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?)
             ON DUPLICATE KEY UPDATE sdk_version = COALESCE(VALUES(sdk_version), sdk_version), last_seen_at = UTC_TIMESTAMP(), installations_count = VALUES(installations_count)',
            [$appDbId, $version, $sdkVersion, $count]
        );
    }

    private static function parseEventTime(mixed $raw): ?string
    {
        try {
            if (is_int($raw) || is_float($raw)) {
                $num = (float) $raw;
                if ($num > 1e11) {
                    $num /= 1000.0;
                }
                $sec = (int) floor($num);
                $ms = (int) floor(($num - $sec) * 1000);
                $ts = $sec;
                $formatted = gmdate('Y-m-d H:i:s', $sec) . sprintf('.%03d', max(0, min(999, $ms)));
            } elseif (is_string($raw) && trim($raw) !== '') {
                $dt = new \DateTimeImmutable($raw, new \DateTimeZone('UTC'));
                $ts = $dt->getTimestamp();
                $formatted = $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.v');
            } else {
                return null;
            }
        } catch (\Throwable) {
            return null;
        }
        if ($ts < time() - 400 * 86400 || $ts > time() + 300) {
            return null;
        }
        return $formatted;
    }

    public static function ingestEvents(array $app, array $payload, ?string $ipHash = null): array
    {
        $v = Validator::validate($payload, [
            'installation_id' => 'required|string|min:6|max:80',
            'session_id' => 'nullable|string|max:80',
            'app_version' => 'nullable|string|max:40',
            'sdk_version' => 'nullable|string|max:32',
            'platform' => 'nullable|string|max:20',
            'events' => 'required|array',
        ]);
        self::assertUid($v['installation_id'], 'installation_id');
        $events = $v['events'];
        if ($events === [] || !array_is_list($events)) {
            throw ApiException::validation(['events' => ['events must be a non-empty list.']]);
        }
        $batchLimit = max(1, min(500, (int) Settings::get('api.event_batch_size', 100)));
        if (count($events) > $batchLimit) {
            throw ApiException::validation(['events' => ["Batch exceeds the limit of {$batchLimit} events."]]);
        }
        if (isset($v['session_id'])) {
            self::assertUid($v['session_id'], 'session_id');
        }
        $topSession = $v['session_id'] ?? null;
        $appVersion = $v['app_version'] ?? null;
        $sdkVersion = $v['sdk_version'] ?? null;
        $platform = $v['platform'] ?? 'android';

        // Ensure installation exists.
        $installation = RecordService::resolveInstallation($app, $v['installation_id']);
        $installationId = (int) $installation['id'];

        $rejected = [];
        $valid = [];
        $seenInBatch = [];
        foreach ($events as $index => $event) {
            if (!is_array($event)) {
                $rejected[] = ['index' => $index, 'id' => null, 'error' => 'Event must be an object.'];
                continue;
            }
            $eventId = $event['id'] ?? ($event['event_id'] ?? null);
            if (!is_string($eventId) || !preg_match(self::UID_PATTERN, $eventId)) {
                $rejected[] = ['index' => $index, 'id' => is_scalar($eventId) ? (string) $eventId : null, 'error' => 'Event id must be 6-80 characters of letters, numbers, dot, colon, underscore or dash.'];
                continue;
            }
            if (isset($seenInBatch[$eventId])) {
                $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Duplicate event id within the same batch.'];
                continue;
            }
            $name = $event['name'] ?? null;
            if (!is_string($name) || !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $name)) {
                $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Event name must be lowercase letters, numbers and underscores (2-64 chars).'];
                continue;
            }
            $rawTime = $event['timestamp'] ?? ($event['occurred_at'] ?? null);
            $occurredAt = self::parseEventTime($rawTime);
            if ($occurredAt === null) {
                $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Event timestamp is missing, invalid, in the future, or older than 400 days.'];
                continue;
            }
            $properties = $event['properties'] ?? null;
            $propertiesJson = null;
            if ($properties !== null) {
                if (!is_array($properties)) {
                    $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Event properties must be an object.'];
                    continue;
                }
                if ($properties !== [] && array_is_list($properties)) {
                    $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Event properties must be an object keyed by property name.'];
                    continue;
                }
                $encoded = json_encode($properties, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                if ($encoded === false || strlen($encoded) > 8192) {
                    $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'Event properties exceed the 8 KB limit.'];
                    continue;
                }
                $propertiesJson = $encoded === '[]' ? null : $encoded;
            }
            $sessionUid = $event['session_id'] ?? $topSession;
            if ($sessionUid !== null) {
                if (!is_string($sessionUid) || !preg_match(self::UID_PATTERN, $sessionUid)) {
                    $rejected[] = ['index' => $index, 'id' => $eventId, 'error' => 'session_id has an invalid format.'];
                    continue;
                }
            }
            $seenInBatch[$eventId] = true;
            $valid[] = [
                'index' => $index,
                'id' => $eventId,
                'name' => $name,
                'occurred_at' => $occurredAt,
                'properties' => $propertiesJson,
                'session_uid' => $sessionUid,
            ];
        }

        // Skip already ingested ids early (idempotency).
        $existingIds = [];
        foreach (array_chunk(array_column($valid, 'id'), 400) as $chunk) {
            $ph = Database::placeholders($chunk);
            $rows = Database::fetchAll(
                "SELECT event_uid FROM events WHERE application_id = ? AND event_uid IN ($ph)",
                array_merge([$app['id']], $chunk)
            );
            foreach ($rows as $r) {
                $existingIds[$r['event_uid']] = true;
            }
        }

        $accepted = 0;
        $duplicates = 0;
        $rejectedCount = count($rejected);
        $minOccurred = null;
        $fresh = [];
        foreach ($valid as $event) {
            if (isset($existingIds[$event['id']])) {
                $duplicates++;
                continue;
            }
            $fresh[] = $event;
        }

        $acceptedEvents = [];
        if ($fresh !== []) {
            $accepted = Database::transaction(function () use ($app, $installationId, $fresh, $appVersion, $sdkVersion, $platform, &$duplicates, &$rejected, &$rejectedCount, &$minOccurred, &$acceptedEvents): int {
                // Prepare sessions.
                $sessionEvents = [];
                foreach ($fresh as $event) {
                    if ($event['session_uid'] !== null) {
                        $sessionEvents[$event['session_uid']][] = $event;
                    }
                }
                $sessionIds = [];
                foreach ($sessionEvents as $sessionUid => $list) {
                    $times = array_column($list, 'occurred_at');
                    sort($times);
                    $startedAt = $times[0];
                    $endTime = null;
                    foreach ($list as $event) {
                        if ($event['name'] === 'session_end') {
                            $endTime = $endTime === null ? $event['occurred_at'] : max($endTime, $event['occurred_at']);
                        }
                    }
                    Database::execute(
                        'INSERT INTO sessions (application_id, installation_id, session_uid, started_at, ended_at, duration_seconds, events_count, app_version, sdk_version, created_at, updated_at)
                         VALUES (?, ?, ?, ?, NULL, NULL, 0, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
                         ON DUPLICATE KEY UPDATE
                            started_at = LEAST(started_at, VALUES(started_at)),
                            app_version = COALESCE(VALUES(app_version), app_version),
                            sdk_version = COALESCE(VALUES(sdk_version), sdk_version),
                            updated_at = UTC_TIMESTAMP()',
                        [$app['id'], $installationId, $sessionUid, $startedAt, $appVersion, $sdkVersion]
                    );
                    $row = Database::fetch('SELECT id, started_at, ended_at FROM sessions WHERE application_id = ? AND session_uid = ?', [$app['id'], $sessionUid]);
                    $sid = (int) $row['id'];
                    $sessionIds[$sessionUid] = $sid;
                    if ($endTime !== null) {
                        $newEnd = $row['ended_at'] !== null && strcmp((string) $row['ended_at'], $endTime) > 0 ? $row['ended_at'] : $endTime;
                        Database::execute(
                            'UPDATE sessions SET ended_at = ?, duration_seconds = GREATEST(0, TIMESTAMPDIFF(SECOND, started_at, ?)), updated_at = UTC_TIMESTAMP() WHERE id = ?',
                            [$newEnd, $newEnd, $sid]
                        );
                    }
                }

                $insert = Database::pdo()->prepare(
                    'INSERT INTO events (application_id, installation_id, session_id, event_uid, name, occurred_at, received_at, app_version, sdk_version, platform, properties)
                     VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), ?, ?, ?, ?)'
                );
                $sessionIncrements = [];
                $acceptedCount = 0;
                foreach ($fresh as $event) {
                    $sid = $event['session_uid'] !== null ? ($sessionIds[$event['session_uid']] ?? null) : null;
                    try {
                        $insert->execute([
                            $app['id'], $installationId, $sid, $event['id'], $event['name'], $event['occurred_at'],
                            $appVersion, $sdkVersion, $platform, $event['properties'],
                        ]);
                    } catch (\PDOException $e) {
                        if (str_contains($e->getMessage(), '1062') || str_contains($e->getMessage(), 'Duplicate')) {
                            $duplicates++;
                            continue;
                        }
                        throw $e;
                    }
                    $acceptedCount++;
                    $acceptedEvents[] = [
                        'event_uid' => $event['id'],
                        'name' => $event['name'],
                        'properties' => $event['properties'] !== null ? (json_decode((string) $event['properties'], true) ?: []) : [],
                    ];
                    $minOccurred = $minOccurred === null ? $event['occurred_at'] : min($minOccurred, $event['occurred_at']);
                    if ($sid !== null) {
                        $sessionIncrements[$sid] = ($sessionIncrements[$sid] ?? 0) + 1;
                    }
                }
                foreach ($sessionIncrements as $sid => $increment) {
                    Database::execute('UPDATE sessions SET events_count = events_count + ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$increment, $sid]);
                }
                return $acceptedCount;
            });
        }

        // Update installation aggregates with accurate distinct-day calculation.
        $totalForInstall = $accepted + $duplicates;
        if ($totalForInstall > 0) {
            Database::execute(
                'UPDATE installations SET
                    total_events = total_events + ?,
                    app_version = COALESCE(?, app_version),
                    sdk_version = COALESCE(?, sdk_version),
                    last_seen_at = GREATEST(last_seen_at, UTC_TIMESTAMP()),
                    first_seen_at = LEAST(first_seen_at, COALESCE(?, first_seen_at)),
                    updated_at = UTC_TIMESTAMP()
                 WHERE id = ?',
                [$accepted, $appVersion, $sdkVersion, $minOccurred, $installationId]
            );
            $activeDays = (int) Database::value('SELECT COUNT(DISTINCT DATE(occurred_at)) FROM events WHERE installation_id = ?', [$installationId]);
            $lastDate = Database::value('SELECT MAX(DATE(occurred_at)) FROM events WHERE installation_id = ?', [$installationId]);
            $sessionCount = (int) Database::value('SELECT COUNT(*) FROM sessions WHERE installation_id = ?', [$installationId]);
            Database::execute(
                'UPDATE installations SET active_days = ?, last_active_date = ?, session_count = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$activeDays, $lastDate, $sessionCount, $installationId]
            );
        }
        if ($appVersion !== null) {
            self::syncVersion((int) $app['id'], $appVersion, $sdkVersion);
        }
        // Evaluate server-side achievements & point rules for authenticated ARION users (never blocks ingestion on failure).
        if ($acceptedEvents !== [] && !empty($installation['arion_user_id'])) {
            $ownerStatus = Database::value('SELECT status FROM arion_users WHERE id = ?', [(int) $installation['arion_user_id']]);
            if ($ownerStatus === 'active') {
                try {
                    GamificationService::processEvents($app, (int) $installation['arion_user_id'], $acceptedEvents);
                } catch (\Throwable $e) {
                    error_log('[arion] gamification evaluation failed: ' . $e->getMessage());
                }
            }
        }

        return [
            'received' => count($events),
            'accepted' => $accepted,
            'duplicates' => $duplicates,
            'rejected_count' => $rejectedCount,
            'rejected' => array_slice($rejected, 0, 50),
        ];
    }

    /**
     * Server-to-server app-open log for apps that run their own backend/admin panel.
     * Records a standard `app_open` event in ARION in addition to the app's own server logs.
     */
    public static function ingestAppOpen(array $app, array $payload, ?string $ipHash = null): array
    {
        $v = Validator::validate($payload, [
            'installation_id' => 'required|string|min:6|max:80',
            'event_id' => 'nullable|string|min:6|max:80',
            'session_id' => 'nullable|string|max:80',
            'occurred_at' => 'nullable',
            'app_version' => 'nullable|string|max:40',
            'sdk_version' => 'nullable|string|max:32',
            'platform' => 'nullable|string|max:20',
            'properties' => 'nullable|array',
        ]);
        self::assertUid($v['installation_id'], 'installation_id');
        if (isset($v['session_id'])) {
            self::assertUid($v['session_id'], 'session_id');
        }
        $eventId = isset($v['event_id']) && is_string($v['event_id']) ? trim($v['event_id']) : '';
        if ($eventId !== '' && !preg_match(self::UID_PATTERN, $eventId)) {
            throw ApiException::validation(['event_id' => ['event_id has an invalid format.']]);
        }
        if ($eventId === '') {
            $eventId = 'appopen_' . bin2hex(random_bytes(10));
        }
        $properties = $v['properties'] ?? null;
        if ($properties !== null && $properties !== [] && array_is_list($properties)) {
            throw ApiException::validation(['properties' => ['properties must be an object keyed by property name.']]);
        }
        $rawTime = array_key_exists('occurred_at', $v) && $v['occurred_at'] !== null && $v['occurred_at'] !== ''
            ? $v['occurred_at']
            : gmdate('Y-m-d\TH:i:s.v\Z');
        $occurredAt = self::parseEventTime($rawTime);
        if ($occurredAt === null) {
            throw ApiException::validation(['occurred_at' => ['occurred_at must be a valid recent timestamp.']]);
        }
        $event = [
            'id' => $eventId,
            'name' => 'app_open',
            'timestamp' => $occurredAt,
        ];
        if (is_array($properties) && $properties !== []) {
            $event['properties'] = $properties;
        }
        $body = [
            'installation_id' => $v['installation_id'],
            'platform' => is_string($v['platform'] ?? null) && $v['platform'] !== '' ? $v['platform'] : 'android',
            'events' => [$event],
        ];
        if (!empty($v['session_id'])) {
            $body['session_id'] = $v['session_id'];
        }
        if (is_string($v['app_version'] ?? null) && $v['app_version'] !== '') {
            $body['app_version'] = $v['app_version'];
        }
        if (is_string($v['sdk_version'] ?? null) && $v['sdk_version'] !== '') {
            $body['sdk_version'] = $v['sdk_version'];
        }
        $result = self::ingestEvents($app, $body, $ipHash);
        $result['app_open'] = true;
        $result['event_id'] = $eventId;
        return $result;
    }

    public static function identify(array $app, array $payload): array
    {
        $v = Validator::validate($payload, [
            'installation_id' => 'required|string|min:6|max:80',
            'user_id' => 'required|string|min:1|max:128',
        ]);
        self::assertUid($v['installation_id'], 'installation_id');
        $userId = trim($v['user_id']);
        if ($userId === '' || preg_match('/[\x00-\x1F\x7F]/', $userId)) {
            throw ApiException::validation(['user_id' => ['user_id is invalid.']]);
        }
        $installation = RecordService::resolveInstallation($app, $v['installation_id']);
        $installationId = (int) $installation['id'];
        if (($installation['external_user_id'] ?? null) !== $userId) {
            Database::execute(
                'UPDATE installations SET external_user_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$userId, $installationId]
            );
            Database::execute(
                'INSERT INTO identity_links (application_id, installation_id, external_user_id, linked_at)
                 VALUES (?, ?, ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE linked_at = linked_at',
                [$app['id'], $installationId, $userId]
            );
        }
        return [
            'installation_id' => $v['installation_id'],
            'external_user_id' => $userId,
            'linked' => true,
        ];
    }

    public static function ingestError(array $app, array $payload): array
    {
        $v = Validator::validate($payload, [
            'message' => 'required|string|min:1|max:500',
            'stack_trace' => 'nullable|string|max:20000',
            'occurred_at' => 'nullable|datetime',
            'error_uid' => 'nullable|string|min:6|max:80',
            'installation_id' => 'nullable|string|max:80',
            'app_version' => 'nullable|string|max:40',
            'sdk_version' => 'nullable|string|max:32',
        ]);
        $contextJson = null;
        if (array_key_exists('context', $payload) && $payload['context'] !== null) {
            if (!is_array($payload['context'])) {
                throw ApiException::validation(['context' => ['Context must be a JSON object.']]);
            }
            $encoded = json_encode($payload['context'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            if ($encoded === false || strlen($encoded) > 8192) {
                throw ApiException::validation(['context' => ['Context exceeds the 8 KB limit.']]);
            }
            $contextJson = $encoded;
        }
        if (!empty($v['error_uid'])) {
            self::assertUid($v['error_uid'], 'error_uid');
            $existing = Database::fetch('SELECT id FROM error_reports WHERE application_id = ? AND error_uid = ?', [$app['id'], $v['error_uid']]);
            if ($existing) {
                return ['id' => (int) $existing['id'], 'duplicate' => true];
            }
        }
        $installationId = null;
        if (!empty($v['installation_id'])) {
            self::assertUid($v['installation_id'], 'installation_id');
            $installation = RecordService::resolveInstallation($app, $v['installation_id']);
            $installationId = $installation ? (int) $installation['id'] : null;
        }
        $occurredAt = $v['occurred_at'] ?? gmdate('Y-m-d H:i:s');
        $id = Database::insert(
            'INSERT INTO error_reports (application_id, installation_id, error_uid, message, stack_trace, context, sdk_version, app_version, occurred_at, received_at, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), "open")',
            [
                $app['id'], $installationId, $v['error_uid'] ?? null, mb_substr($v['message'], 0, 500), $v['stack_trace'] ?? null,
                $contextJson, $v['sdk_version'] ?? null, $v['app_version'] ?? null, $occurredAt,
            ]
        );
        // Throttle error notifications: at most one per application every 10 minutes.
        $link = '/owner/apps/detail/?id=' . $app['app_id'];
        $recent = Database::fetch(
            "SELECT id FROM notifications WHERE type = 'sdk_error' AND link = ? AND created_at > (UTC_TIMESTAMP() - INTERVAL 10 MINUTE) LIMIT 1",
            [$link]
        );
        if (!$recent) {
            NotificationService::create(
                'sdk_error',
                'error',
                'New error reported',
                "{$app['name']}: " . mb_substr($v['message'], 0, 160),
                $link,
                'on_new_error'
            );
        }
        return ['id' => $id, 'duplicate' => false];
    }
}
