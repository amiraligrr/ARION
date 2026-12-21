<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\Database;
use Arion\Core\RateLimiter;
use Arion\Core\Settings;

final class JobService
{
    public const JOBS = ['retention', 'backup', 'snapshots'];

    /** @return array<int,array<string,mixed>> results of jobs executed during this tick */
    public static function tick(): array
    {
        $results = [];
        $lastRetention = Database::fetch("SELECT last_run_at, last_status FROM job_runs WHERE job_name = 'retention'");
        $due = true;
        if ($lastRetention && $lastRetention['last_run_at'] !== null) {
            $due = strtotime($lastRetention['last_run_at'] . ' UTC') < time() - 3600;
        }
        if ($due) {
            $results[] = self::run('retention');
        }
        try {
            $backup = BackupService::scheduleIfDue();
            if ($backup !== null) {
                $results[] = ['job' => 'backup', 'status' => 'success', 'backup' => $backup];
            }
        } catch (\Throwable $e) {
            error_log('[arion] scheduled backup failed: ' . $e->getMessage());
            $results[] = ['job' => 'backup', 'status' => 'error', 'message' => $e->getMessage()];
        }
        $lastSnapshots = Database::fetch("SELECT last_run_at FROM job_runs WHERE job_name = 'snapshots'");
        $snapDue = !$lastSnapshots || $lastSnapshots['last_run_at'] === null || strtotime((string) $lastSnapshots['last_run_at'] . ' UTC') < time() - 86400;
        if ($snapDue) {
            $results[] = self::run('snapshots');
        }
        return $results;
    }

    public static function work(): void
    {
        if (function_exists('pcntl_signal')) {
            pcntl_async_signals(true);
            pcntl_signal(SIGTERM, fn () => exit(0));
            pcntl_signal(SIGINT, fn () => exit(0));
        }
        while (true) {
            try {
                self::tick();
            } catch (\Throwable $e) {
                error_log('[arion] worker tick failed: ' . $e->getMessage());
            }
            sleep(60);
        }
    }

    public static function run(string $job): array
    {
        $started = microtime(true);
        try {
            $result = match ($job) {
                'retention' => self::retention(),
                'backup' => ['message' => BackupService::scheduleIfDue() ? 'Scheduled backup completed.' : 'No scheduled backup was due.'],
                'snapshots' => ['message' => 'Leaderboard snapshots updated: ' . GamificationService::snapshotLeaderboards() . ' period(s).'],
                default => throw new \InvalidArgumentException("Unknown job: {$job}"),
            };
            $duration = (int) round((microtime(true) - $started) * 1000);
            $message = (string) ($result['message'] ?? 'Completed.');
            Database::execute(
                'INSERT INTO job_runs (job_name, last_run_at, last_status, last_message, duration_ms, updated_at)
                 VALUES (?, UTC_TIMESTAMP(), "success", ?, ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE last_run_at = UTC_TIMESTAMP(), last_status = "success", last_message = VALUES(last_message), duration_ms = VALUES(duration_ms), updated_at = UTC_TIMESTAMP()',
                [$job, substr($message, 0, 500), $duration]
            );
            return ['job' => $job, 'status' => 'success', 'message' => $message, 'duration_ms' => $duration, 'result' => $result];
        } catch (\Throwable $e) {
            $duration = (int) round((microtime(true) - $started) * 1000);
            Database::execute(
                'INSERT INTO job_runs (job_name, last_run_at, last_status, last_message, duration_ms, updated_at)
                 VALUES (?, UTC_TIMESTAMP(), "error", ?, ?, UTC_TIMESTAMP())
                 ON DUPLICATE KEY UPDATE last_run_at = UTC_TIMESTAMP(), last_status = "error", last_message = VALUES(last_message), duration_ms = VALUES(duration_ms), updated_at = UTC_TIMESTAMP()',
                [$job, substr($e->getMessage(), 0, 500), $duration]
            );
            return ['job' => $job, 'status' => 'error', 'message' => $e->getMessage(), 'duration_ms' => $duration];
        }
    }

    /** Data retention + housekeeping job. */
    public static function retention(): array
    {
        $retention = Settings::all()['retention'];
        $counts = [];
        $now = time();

        $cutoff = fn (string $key, int $default): string => gmdate('Y-m-d H:i:s', $now - max(1, (int) ($retention[$key] ?? $default)) * 86400);

        $eventsCutoff = $cutoff('events_days', 365);
        $counts['events_deleted'] = Database::execute('DELETE FROM events WHERE occurred_at < ?', [$eventsCutoff]);
        $counts['sessions_deleted'] = Database::execute('DELETE FROM sessions WHERE started_at < ?', [$eventsCutoff]);

        $defaultRecordsCutoffDays = max(1, (int) ($retention['records_days'] ?? 730));
        $schemas = Database::fetchAll('SELECT id, retention_days FROM record_schemas');
        $recordsDeleted = 0;
        foreach ($schemas as $schema) {
            $days = $schema['retention_days'] !== null ? (int) $schema['retention_days'] : $defaultRecordsCutoffDays;
            $recordsDeleted += Database::execute(
                'DELETE FROM dynamic_records WHERE schema_id = ? AND created_at < ?',
                [$schema['id'], gmdate('Y-m-d H:i:s', $now - max(1, $days) * 86400)]
            );
        }
        $counts['records_deleted'] = $recordsDeleted;

        $counts['error_reports_deleted'] = Database::execute('DELETE FROM error_reports WHERE received_at < ?', [$cutoff('error_reports_days', 90)]);
        $counts['api_logs_deleted'] = Database::execute('DELETE FROM api_logs WHERE created_at < ?', [$cutoff('api_logs_days', 30)]);
        $counts['audit_logs_deleted'] = Database::execute('DELETE FROM audit_logs WHERE created_at < ?', [$cutoff('audit_logs_days', 365)]);
        $adCutoff = $cutoff('ad_stats_days', 365);
        $counts['ad_clicks_deleted'] = Database::execute('DELETE FROM ad_clicks WHERE clicked_at < ?', [$adCutoff]);
        $counts['ad_impressions_deleted'] = Database::execute('DELETE FROM ad_impressions WHERE shown_at < ?', [$adCutoff]);

        // Housekeeping
        $counts['expired_sessions_deleted'] = Database::execute(
            'DELETE FROM owner_sessions WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY) OR (revoked_at IS NOT NULL AND revoked_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY))'
        );
        $counts['login_attempts_deleted'] = Database::execute('DELETE FROM login_attempts WHERE attempted_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY)');
        $counts['notifications_deleted'] = Database::execute('DELETE FROM notifications WHERE read_at IS NOT NULL AND read_at < (UTC_TIMESTAMP() - INTERVAL 90 DAY)');
        $counts['rate_limits_deleted'] = RateLimiter::cleanup();

        // Identity / OAuth / support housekeeping
        $counts['phone_verifications_deleted'] = Database::execute('DELETE FROM phone_verifications WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 2 DAY) OR (consumed_at IS NOT NULL AND consumed_at < (UTC_TIMESTAMP() - INTERVAL 2 DAY))');
        $counts['oauth_codes_deleted'] = Database::execute('DELETE FROM oauth_authorization_codes WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY) OR (consumed_at IS NOT NULL AND consumed_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY))');
        $counts['oauth_access_tokens_deleted'] = Database::execute('DELETE FROM oauth_access_tokens WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY) OR (revoked_at IS NOT NULL AND revoked_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY))');
        $counts['oauth_refresh_tokens_deleted'] = Database::execute('DELETE FROM oauth_refresh_tokens WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY) OR (revoked_at IS NOT NULL AND revoked_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY))');
        $counts['login_attempts_deleted'] += Database::execute("DELETE FROM login_attempts WHERE email LIKE 'user:%' AND attempted_at < (UTC_TIMESTAMP() - INTERVAL 30 DAY)");
        $counts['users_purged'] = IdentityService::purgeExpiredDeletions();

        $summary = [];
        foreach ($counts as $key => $value) {
            if ($value > 0) {
                $summary[] = str_replace('_', ' ', $key) . ': ' . $value;
            }
        }
        $message = $summary === [] ? 'Retention check completed; nothing to delete.' : 'Retention completed — ' . implode(', ', $summary) . '.';
        return ['message' => $message, 'counts' => $counts];
    }

    public static function status(): array
    {
        $rows = Database::fetchAll('SELECT * FROM job_runs');
        $byName = [];
        foreach ($rows as $row) {
            $byName[$row['job_name']] = $row;
        }
        $out = [];
        foreach (self::JOBS as $job) {
            $row = $byName[$job] ?? null;
            $out[] = [
                'name' => $job,
                'label' => match ($job) {
                    'retention' => 'Retention & cleanup',
                    'backup' => 'Scheduled backups',
                    'snapshots' => 'Leaderboard snapshots',
                    default => $job,
                },
                'last_run_at' => $row['last_run_at'] ?? null,
                'last_status' => $row['last_status'] ?? 'never',
                'last_message' => $row['last_message'] ?? null,
                'duration_ms' => isset($row['duration_ms']) ? (int) $row['duration_ms'] : null,
            ];
        }
        return $out;
    }
}
