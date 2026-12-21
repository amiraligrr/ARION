<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\Database;

final class AuditService
{
    public static function log(
        string $actorType,
        ?string $actorId,
        string $action,
        ?string $entityType = null,
        ?string $entityId = null,
        array $metadata = [],
        ?string $ipHash = null,
    ): void {
        try {
            Database::execute(
                'INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, metadata, ip_hash, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [
                    $actorType,
                    $actorId,
                    $action,
                    $entityType,
                    $entityId,
                    $metadata === [] ? null : json_encode($metadata, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    $ipHash,
                ]
            );
        } catch (\Throwable) {
            // Audit logging must never take down the request path; errors are surfaced in logs.
            error_log('[arion] failed to write audit log: ' . $action);
        }
    }

    public static function owner(int $ownerId, string $action, ?string $entityType = null, ?string $entityId = null, array $metadata = [], ?string $ipHash = null): void
    {
        self::log('owner', (string) $ownerId, $action, $entityType, $entityId, $metadata, $ipHash);
    }

    public static function application(int $appDbId, string $action, ?string $entityType = null, ?string $entityId = null, array $metadata = [], ?string $ipHash = null): void
    {
        self::log('application', (string) $appDbId, $action, $entityType, $entityId, $metadata, $ipHash);
    }

    public static function system(string $action, ?string $entityType = null, ?string $entityId = null, array $metadata = []): void
    {
        self::log('system', null, $action, $entityType, $entityId, $metadata);
    }
}
