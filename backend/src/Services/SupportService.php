<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Settings;
use Arion\Core\Validator;

/**
 * Central support tickets shared by User Portal, connected Android apps (OAuth bearer) and Owner Control Center.
 */
final class SupportService
{
    public const STATUSES = ['open', 'answered', 'pending', 'resolved', 'closed'];
    public const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
    private const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
    private const ALLOWED_MIME = [
        'image/png' => 'png', 'image/jpeg' => 'jpg', 'image/webp' => 'webp',
        'application/pdf' => 'pdf', 'text/plain' => 'txt',
    ];

    public static function storageDir(): string
    {
        return rtrim((string) Env::get('ARION_SUPPORT_PATH', dirname(__DIR__, 2) . '/storage/support'), '/');
    }

    public static function deleteStoredAttachment(string $relativePath): void
    {
        $clean = ltrim($relativePath, '/');
        if ($clean === '' || str_contains($clean, '..')) {
            return;
        }
        $full = self::storageDir() . '/' . $clean;
        if (is_file($full)) {
            @unlink($full);
        }
    }

    /** @return array{id:int,original_name:string,mime:string,size_bytes:int,url:string} */
    private static function storeAttachment(array $file, int $ticketId, ?int $messageId, string $uploaderType): array
    {
        $name = is_string($file['filename'] ?? null) ? trim($file['filename']) : '';
        $data = is_string($file['data_base64'] ?? null) ? $file['data_base64'] : '';
        if (preg_match('#^data:[^;]+;base64,#', $data)) {
            $data = substr($data, strpos($data, ',') + 1);
        }
        $binary = base64_decode(preg_replace('/\s+/', '', $data) ?? '', true);
        if ($binary === false || $binary === '') {
            throw ApiException::validation(['attachments' => ['Attachment data is missing or not valid base64.']]);
        }
        if (strlen($binary) > self::MAX_ATTACHMENT_BYTES) {
            throw ApiException::validation(['attachments' => ['Each attachment must be 2 MB or smaller.']]);
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($binary);
        if (!is_string($mime) || !isset(self::ALLOWED_MIME[$mime])) {
            throw ApiException::validation(['attachments' => ['Unsupported attachment type. Allowed: PNG, JPEG, WebP, PDF, plain text.']]);
        }
        if (str_starts_with($mime, 'image/')) {
            $info = @getimagesizefromstring($binary);
            if ($info === false || $info[0] > 6000 || $info[1] > 6000) {
                throw ApiException::validation(['attachments' => ['Image attachment is invalid or too large.']]);
            }
        }
        $day = gmdate('Ymd');
        $dir = self::storageDir() . '/tickets/' . $ticketId . '/' . $day;
        if (!is_dir($dir) && !@mkdir($dir, 0770, true) && !is_dir($dir)) {
            throw ApiException::serviceUnavailable('Support attachment storage is unavailable.', 'storage_unavailable');
        }
        $filename = bin2hex(random_bytes(12)) . '.' . self::ALLOWED_MIME[$mime];
        if (@file_put_contents($dir . '/' . $filename, $binary) === false) {
            throw ApiException::serviceUnavailable('Unable to store attachment.', 'storage_unavailable');
        }
        $relative = 'tickets/' . $ticketId . '/' . $day . '/' . $filename;
        $original = $name !== '' ? mb_substr(preg_replace('/[\/\\\\\x00-\x1F]/', '_', $name) ?? 'attachment', 0, 180) : ('attachment.' . self::ALLOWED_MIME[$mime]);
        $id = Database::insert(
            'INSERT INTO support_attachments (ticket_id, message_id, uploader_type, original_name, path, mime, size_bytes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
            [$ticketId, $messageId, $uploaderType === 'owner' ? 'owner' : 'user', $original, $relative, $mime, strlen($binary)]
        );
        return ['id' => $id, 'original_name' => $original, 'mime' => $mime, 'size_bytes' => strlen($binary), 'path' => $relative];
    }

    private static function validateAttachmentInput(mixed $attachments): array
    {
        if ($attachments === null) {
            return [];
        }
        if (!is_array($attachments) || !array_is_list($attachments)) {
            throw ApiException::validation(['attachments' => ['Attachments must be a list.']]);
        }
        if (count($attachments) > 3) {
            throw ApiException::validation(['attachments' => ['A message can include at most 3 attachments.']]);
        }
        foreach ($attachments as $a) {
            if (!is_array($a)) {
                throw ApiException::validation(['attachments' => ['Each attachment must be an object.']]);
            }
        }
        return $attachments;
    }

    public static function formatAttachment(array $row, string $basePath): array
    {
        return [
            'id' => (int) $row['id'],
            'original_name' => $row['original_name'],
            'mime' => $row['mime'],
            'size_bytes' => (int) $row['size_bytes'],
            'is_image' => str_starts_with((string) $row['mime'], 'image/'),
            'url' => $basePath . '/' . (int) $row['id'],
            'created_at' => $row['created_at'] ?? null,
        ];
    }

    private static function attachmentsForTickets(array $ticketIds, string $basePath): array
    {
        if ($ticketIds === []) {
            return [];
        }
        $ph = Database::placeholders($ticketIds);
        $rows = Database::fetchAll("SELECT * FROM support_attachments WHERE ticket_id IN ($ph) ORDER BY id ASC", $ticketIds);
        $map = [];
        foreach ($rows as $r) {
            $map[(int) $r['message_id'] ?? 0][] = self::formatAttachment($r, $basePath);
        }
        return $map;
    }

    private static function appInfo(?array $appRow): ?array
    {
        if (!$appRow || empty($appRow['app_public_id'])) {
            return null;
        }
        return [
            'app_id' => $appRow['app_public_id'],
            'name' => $appRow['app_name'],
            'icon_url' => AppService::iconUrl(['app_id' => $appRow['app_public_id'], 'icon_path' => $appRow['app_icon_path'] ?? null]),
        ];
    }

    // ───────────────────────────── User / SDK side ─────────────────────────────

    public static function createTicket(array $user, array $data, ?int $forcedAppDbId, string $ipHash): array
    {
        $v = Validator::validate($data, [
            'subject' => 'required|string|min:3|max:160',
            'description' => 'required|string|min:1|max:5000',
            'priority' => 'nullable|string|in:' . implode(',', self::PRIORITIES),
            'source_application_id' => 'nullable|string|max:32',
        ]);
        $appDbId = $forcedAppDbId;
        if ($appDbId === null && !empty($data['source_application_id']) && is_string($data['source_application_id'])) {
            $app = AppService::findRaw($data['source_application_id']);
            if ($app) {
                $appDbId = (int) $app['id'];
            }
        }
        $attachments = self::validateAttachmentInput($data['attachments'] ?? []);
        $priority = $v['priority'] ?? (string) Settings::get('gamification.default_ticket_priority', 'normal');
        if (!in_array($priority, self::PRIORITIES, true)) {
            $priority = 'normal';
        }
        $storedPaths = [];
        try {
            $ticketId = Database::transaction(function () use ($user, $v, $appDbId, $priority, $attachments, $ipHash, &$storedPaths): int {
                $ticketNo = null;
                for ($i = 0; $i < 8; $i++) {
                    $candidate = 'TK-' . random_int(100000, 999999);
                    if (!Database::fetch('SELECT id FROM support_tickets WHERE ticket_no = ?', [$candidate])) {
                        $ticketNo = $candidate;
                        break;
                    }
                }
                $ticketNo = $ticketNo ?? ('TK-' . strtoupper(bin2hex(random_bytes(3))));
                $ticketId = Database::insert(
                    'INSERT INTO support_tickets (ticket_no, user_id, application_id, subject, description, priority, status, created_at, updated_at, last_response_at)
                     VALUES (?, ?, ?, ?, ?, ?, "open", UTC_TIMESTAMP(), UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                    [$ticketNo, $user['id'], $appDbId, $v['subject'], $v['description'], $priority]
                );
                $messageId = Database::insert(
                    'INSERT INTO support_messages (ticket_id, sender_type, sender_id, body, created_at) VALUES (?, "user", ?, ?, UTC_TIMESTAMP())',
                    [$ticketId, $user['id'], $v['description']]
                );
                foreach ($attachments as $att) {
                    $stored = self::storeAttachment($att, $ticketId, $messageId, 'user');
                    $storedPaths[] = $stored['path'];
                }
                AuditService::log('user', (string) $user['id'], 'support.ticket_created', 'support_ticket', (string) $ticketId, ['ticket_no' => $ticketNo, 'priority' => $priority], $ipHash);
                NotificationService::create('support_ticket', $priority === 'urgent' ? 'warning' : 'info', 'New support ticket', "{$ticketNo}: " . mb_substr($v['subject'], 0, 120), '/owner/support/?ticket=' . $ticketId, 'on_new_ticket');
                return $ticketId;
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $p) {
                self::deleteStoredAttachment($p);
            }
            throw $e;
        }
        return self::userTicketDetail($user, $ticketId);
    }

    public static function listUserTickets(array $user, array $filters = []): array
    {
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(50, (int) ($filters['per_page'] ?? 15)));
        $where = ['t.user_id = ?'];
        $params = [$user['id']];
        if (!empty($filters['status']) && in_array($filters['status'], self::STATUSES, true)) {
            $where[] = 't.status = ?';
            $params[] = $filters['status'];
        }
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM support_tickets t WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT t.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path,
                    (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS messages_count,
                    (SELECT MAX(m.created_at) FROM support_messages m WHERE m.ticket_id = t.id) AS last_message_at
             FROM support_tickets t LEFT JOIN applications a ON a.id = t.application_id
             WHERE {$whereSql} ORDER BY t.updated_at DESC, t.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'ticket_no' => $r['ticket_no'],
            'subject' => $r['subject'],
            'priority' => $r['priority'],
            'status' => $r['status'],
            'application' => self::appInfo($r),
            'messages_count' => (int) $r['messages_count'],
            'last_message_at' => $r['last_message_at'],
            'last_response_at' => $r['last_response_at'],
            'created_at' => $r['created_at'],
            'updated_at' => $r['updated_at'],
        ], $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    public static function userTicketDetail(array $user, int $ticketId, bool $forOwner = false): array
    {
        $row = Database::fetch(
            'SELECT t.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path, u.public_id AS user_public_id, u.username, u.display_name, u.first_name, u.last_name, u.avatar_path AS user_avatar_path
             FROM support_tickets t JOIN arion_users u ON u.id = t.user_id LEFT JOIN applications a ON a.id = t.application_id WHERE t.id = ?',
            [$ticketId]
        );
        if (!$row || (!$forOwner && (int) $row['user_id'] !== (int) $user['id'])) {
            throw ApiException::notFound('Support ticket not found.', 'ticket_not_found');
        }
        $messages = Database::fetchAll('SELECT * FROM support_messages WHERE ticket_id = ? ORDER BY id ASC', [$ticketId]);
        $attachments = self::attachmentsForTickets([$ticketId], $forOwner ? '/api/v1/support/attachments' : '/api/v1/me/support/attachments');
        $formattedMessages = array_map(fn (array $m) => [
            'id' => (int) $m['id'],
            'sender_type' => $m['sender_type'],
            'sender_name' => $m['sender_type'] === 'owner' ? 'ARION Support' : ($m['sender_type'] === 'system' ? 'System' : ($row['display_name'] ?: $row['username'])),
            'body' => $m['body'],
            'created_at' => $m['created_at'],
            'attachments' => $attachments[(int) $m['id']] ?? [],
        ], $messages);
        return [
            'id' => (int) $row['id'],
            'ticket_no' => $row['ticket_no'],
            'subject' => $row['subject'],
            'description' => $row['description'],
            'priority' => $row['priority'],
            'status' => $row['status'],
            'application' => self::appInfo($row),
            'user' => [
                'user_id' => $row['user_public_id'],
                'username' => $row['username'],
                'display_name' => $row['display_name'] ?: trim($row['first_name'] . ' ' . $row['last_name']),
                'avatar_url' => IdentityService::avatarUrl(['public_id' => $row['user_public_id'], 'avatar_path' => $row['user_avatar_path'], 'display_name' => $row['display_name'], 'username' => $row['username']]),
            ],
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
            'last_response_at' => $row['last_response_at'],
            'closed_at' => $row['closed_at'],
            'messages' => $formattedMessages,
        ];
    }

    public static function userReply(array $user, int $ticketId, array $data, string $ipHash): array
    {
        $ticket = Database::fetch('SELECT * FROM support_tickets WHERE id = ? AND user_id = ?', [$ticketId, $user['id']]);
        if (!$ticket) {
            throw ApiException::notFound('Support ticket not found.', 'ticket_not_found');
        }
        if ($ticket['status'] === 'closed') {
            throw ApiException::conflict('This ticket is closed. Please create a new ticket.', 'ticket_closed');
        }
        $body = isset($data['body']) && is_string($data['body']) ? trim($data['body']) : '';
        if (mb_strlen($body) > 5000) {
            throw ApiException::validation(['body' => ['Message must be at most 5000 characters.']]);
        }
        $attachments = self::validateAttachmentInput($data['attachments'] ?? []);
        if ($body === '' && $attachments === []) {
            throw ApiException::validation(['body' => ['Write a message or attach a file.']]);
        }
        $storedPaths = [];
        try {
            Database::transaction(function () use ($ticket, $user, $body, $attachments, $ipHash, &$storedPaths): void {
                $messageId = Database::insert(
                    'INSERT INTO support_messages (ticket_id, sender_type, sender_id, body, created_at) VALUES (?, "user", ?, ?, UTC_TIMESTAMP())',
                    [$ticket['id'], $user['id'], $body !== '' ? $body : null]
                );
                foreach ($attachments as $att) {
                    $stored = self::storeAttachment($att, (int) $ticket['id'], (int) $messageId, 'user');
                    $storedPaths[] = $stored['path'];
                }
                Database::execute('UPDATE support_tickets SET status = "open", last_response_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?', [$ticket['id']]);
                AuditService::log('user', (string) $user['id'], 'support.user_reply', 'support_ticket', (string) $ticket['id'], [], $ipHash);
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $p) {
                self::deleteStoredAttachment($p);
            }
            throw $e;
        }
        return self::userTicketDetail($user, $ticketId);
    }

    public static function attachmentForUser(array $user, int $attachmentId): array
    {
        $row = Database::fetch(
            'SELECT sa.*, st.user_id FROM support_attachments sa JOIN support_tickets st ON st.id = sa.ticket_id WHERE sa.id = ?',
            [$attachmentId]
        );
        if (!$row || (int) $row['user_id'] !== (int) $user['id']) {
            throw ApiException::notFound('Attachment not found.', 'attachment_not_found');
        }
        return $row;
    }

    public static function attachmentForOwner(int $attachmentId): array
    {
        $row = Database::fetch('SELECT * FROM support_attachments WHERE id = ?', [$attachmentId]);
        if (!$row) {
            throw ApiException::notFound('Attachment not found.', 'attachment_not_found');
        }
        return $row;
    }

    public static function attachmentPath(array $row): string
    {
        $clean = ltrim((string) $row['path'], '/');
        if ($clean === '' || str_contains($clean, '..')) {
            throw ApiException::notFound('Attachment not found.', 'attachment_not_found');
        }
        $full = self::storageDir() . '/' . $clean;
        if (!is_file($full)) {
            throw ApiException::notFound('Attachment file is missing.', 'attachment_not_found');
        }
        return $full;
    }

    // ───────────────────────────── Owner side ─────────────────────────────

    public static function ownerList(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['status']) && in_array($filters['status'], self::STATUSES, true)) {
            $where[] = 't.status = ?';
            $params[] = $filters['status'];
        }
        if (!empty($filters['priority']) && in_array($filters['priority'], self::PRIORITIES, true)) {
            $where[] = 't.priority = ?';
            $params[] = $filters['priority'];
        }
        if (!empty($filters['app_id'])) {
            $app = AppService::findRaw((string) $filters['app_id']);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 't.application_id = ?';
            $params[] = $app['id'];
        }
        if (!empty($filters['search'])) {
            $like = '%' . AppService::escapeLike(trim((string) $filters['search'])) . '%';
            $where[] = '(t.ticket_no LIKE ? OR t.subject LIKE ? OR u.username LIKE ? OR u.public_id LIKE ? OR u.display_name LIKE ?)';
            array_push($params, $like, $like, $like, $like, $like);
        }
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM support_tickets t JOIN arion_users u ON u.id = t.user_id WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT t.*, a.app_id AS app_public_id, a.name AS app_name, a.icon_path AS app_icon_path,
                    u.public_id AS user_public_id, u.username, u.display_name, u.first_name, u.last_name, u.avatar_path AS user_avatar_path,
                    (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS messages_count,
                    (SELECT body FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message
             FROM support_tickets t JOIN arion_users u ON u.id = t.user_id LEFT JOIN applications a ON a.id = t.application_id
             WHERE {$whereSql} ORDER BY FIELD(t.status, 'open', 'answered', 'pending', 'resolved', 'closed'), t.updated_at DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'ticket_no' => $r['ticket_no'],
            'subject' => $r['subject'],
            'priority' => $r['priority'],
            'status' => $r['status'],
            'application' => self::appInfo($r),
            'user' => [
                'user_id' => $r['user_public_id'],
                'username' => $r['username'],
                'display_name' => $r['display_name'] ?: trim($r['first_name'] . ' ' . $r['last_name']),
            ],
            'messages_count' => (int) $r['messages_count'],
            'last_message' => $r['last_message'] !== null ? mb_substr((string) $r['last_message'], 0, 140) : null,
            'last_response_at' => $r['last_response_at'],
            'created_at' => $r['created_at'],
            'updated_at' => $r['updated_at'],
        ], $rows);
        $counts = [];
        foreach (Database::fetchAll('SELECT status, COUNT(*) c FROM support_tickets GROUP BY status') as $c) {
            $counts[$c['status']] = (int) $c['c'];
        }
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage, 'status_counts' => $counts];
    }

    public static function ownerDetail(int $ticketId, ?array $owner = null): array
    {
        $dummy = $owner ?? ['id' => 0];
        return self::userTicketDetail($dummy, $ticketId, true);
    }

    public static function ownerReply(int $ticketId, array $data, int $ownerId, string $ipHash): array
    {
        $ticket = Database::fetch('SELECT * FROM support_tickets WHERE id = ?', [$ticketId]);
        if (!$ticket) {
            throw ApiException::notFound('Support ticket not found.', 'ticket_not_found');
        }
        $body = isset($data['body']) && is_string($data['body']) ? trim($data['body']) : '';
        if (mb_strlen($body) > 5000) {
            throw ApiException::validation(['body' => ['Message must be at most 5000 characters.']]);
        }
        $attachments = self::validateAttachmentInput($data['attachments'] ?? []);
        if ($body === '' && $attachments === []) {
            throw ApiException::validation(['body' => ['Write a reply or attach a file.']]);
        }
        $storedPaths = [];
        try {
            Database::transaction(function () use ($ticket, $body, $attachments, $ownerId, $ipHash, &$storedPaths): void {
                $messageId = Database::insert(
                    'INSERT INTO support_messages (ticket_id, sender_type, sender_id, body, created_at) VALUES (?, "owner", ?, ?, UTC_TIMESTAMP())',
                    [$ticket['id'], $ownerId, $body !== '' ? $body : null]
                );
                foreach ($attachments as $att) {
                    $stored = self::storeAttachment($att, (int) $ticket['id'], (int) $messageId, 'owner');
                    $storedPaths[] = $stored['path'];
                }
                Database::execute(
                    'UPDATE support_tickets SET status = IF(status IN ("open","pending","answered"), "answered", status), last_response_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$ticket['id']]
                );
                AuditService::owner($ownerId, 'support.owner_reply', 'support_ticket', (string) $ticket['id'], ['ticket_no' => $ticket['ticket_no']], $ipHash);
            });
        } catch (\Throwable $e) {
            foreach ($storedPaths as $p) {
                self::deleteStoredAttachment($p);
            }
            throw $e;
        }
        return self::ownerDetail($ticketId);
    }

    public static function ownerUpdate(int $ticketId, array $data, int $ownerId, string $ipHash): array
    {
        $ticket = Database::fetch('SELECT * FROM support_tickets WHERE id = ?', [$ticketId]);
        if (!$ticket) {
            throw ApiException::notFound('Support ticket not found.', 'ticket_not_found');
        }
        $updates = [];
        if (array_key_exists('status', $data)) {
            if (!in_array($data['status'], self::STATUSES, true)) {
                throw ApiException::validation(['status' => ['Invalid status.']]);
            }
            $updates['status'] = $data['status'];
            if (in_array($data['status'], ['resolved', 'closed'], true)) {
                $updates['closed_at'] = gmdate('Y-m-d H:i:s');
                $updates['closed_by'] = 'owner';
            } else {
                $updates['closed_at'] = null;
                $updates['closed_by'] = null;
            }
        }
        if (array_key_exists('priority', $data)) {
            if (!in_array($data['priority'], self::PRIORITIES, true)) {
                throw ApiException::validation(['priority' => ['Invalid priority.']]);
            }
            $updates['priority'] = $data['priority'];
        }
        if ($updates === []) {
            throw ApiException::validation(['ticket' => ['No updates were provided.']]);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $ticketId;
        Database::execute("UPDATE support_tickets SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        AuditService::owner($ownerId, 'support.ticket_updated', 'support_ticket', (string) $ticketId, ['fields' => array_keys($updates)], $ipHash);
        return self::ownerDetail($ticketId);
    }
}
