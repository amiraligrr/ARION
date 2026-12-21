<?php

declare(strict_types=1);

namespace Arion\Core;

/**
 * Fixed-window rate limiter backed by MySQL (works across PHP workers/containers).
 */
final class RateLimiter
{
    /**
     * @return array{allowed:bool,limit:int,remaining:int,retry_after:int,hits:int}
     */
    public static function hit(string $key, int $limit, int $windowSeconds = 60): array
    {
        $bucket = substr($key, 0, 190);
        $now = time();
        $windowStart = $now - ($now % $windowSeconds);

        Database::execute(
            'INSERT INTO rate_limits (bucket_key, window_start, hits, updated_at)
             VALUES (?, ?, 1, CURRENT_TIMESTAMP)
             ON DUPLICATE KEY UPDATE
                hits = IF(rate_limits.window_start = VALUES(window_start), rate_limits.hits + 1, 1),
                window_start = VALUES(window_start),
                updated_at = CURRENT_TIMESTAMP',
            [$bucket, $windowStart]
        );
        $row = Database::fetch('SELECT hits, window_start FROM rate_limits WHERE bucket_key = ?', [$bucket]);
        $hits = (int) ($row['hits'] ?? 1);
        $start = (int) ($row['window_start'] ?? $windowStart);
        $retryAfter = max(1, ($start + $windowSeconds) - $now);

        return [
            'allowed' => $hits <= $limit,
            'limit' => $limit,
            'remaining' => max(0, $limit - $hits),
            'retry_after' => $retryAfter,
            'hits' => $hits,
        ];
    }

    public static function enforce(string $key, int $limit, int $windowSeconds = 60): array
    {
        $result = self::hit($key, $limit, $windowSeconds);
        if (!$result['allowed']) {
            throw ApiException::tooManyRequests($result['retry_after']);
        }
        return $result;
    }

    public static function cleanup(): int
    {
        return Database::execute('DELETE FROM rate_limits WHERE updated_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY)');
    }
}
