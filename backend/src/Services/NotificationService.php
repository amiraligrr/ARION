<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\Database;
use Arion\Core\Settings;

final class NotificationService
{
    public const SEVERITIES = ['info', 'success', 'warning', 'error'];

    public static function create(
        string $type,
        string $severity,
        string $title,
        ?string $message = null,
        ?string $link = null,
        ?string $prefKey = null,
    ): ?int {
        if (!in_array($severity, self::SEVERITIES, true)) {
            $severity = 'info';
        }
        if ($prefKey !== null && Settings::get('notifications.' . $prefKey, true) === false) {
            return null;
        }
        try {
            return Database::insert(
                'INSERT INTO notifications (type, severity, title, message, link, created_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [$type, $severity, mb_substr($title, 0, 160), $message !== null ? mb_substr($message, 0, 500) : null, $link,]
            );
        } catch (\Throwable) {
            return null;
        }
    }

    public static function list(int $limit = 30): array
    {
        $rows = Database::fetchAll(
            'SELECT id, type, severity, title, message, link, read_at, created_at
             FROM notifications ORDER BY created_at DESC, id DESC LIMIT ' . max(1, min(100, $limit))
        );
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'type' => $r['type'],
            'severity' => $r['severity'],
            'title' => $r['title'],
            'message' => $r['message'],
            'link' => $r['link'],
            'read_at' => $r['read_at'],
            'is_read' => $r['read_at'] !== null,
            'created_at' => $r['created_at'],
        ], $rows);
    }

    public static function unreadCount(): int
    {
        return (int) Database::value('SELECT COUNT(*) FROM notifications WHERE read_at IS NULL');
    }

    public static function markRead(int $id): bool
    {
        return Database::execute('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE id = ? AND read_at IS NULL', [$id]) > 0;
    }

    public static function markAllRead(): int
    {
        return Database::execute('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE read_at IS NULL');
    }
}
