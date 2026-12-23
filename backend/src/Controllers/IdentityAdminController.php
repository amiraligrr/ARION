<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\AuditService;
use Arion\Services\IdentityService;
use Arion\Services\OAuthService;

/**
 * Owner management of central ARION accounts, OAuth/OIDC clients, consents, signing keys and identity audit logs.
 */
final class IdentityAdminController extends Controller
{
    public function overview(Request $req, array $params): Response
    {
        $overview = IdentityService::overviewStats();
        $accounts = IdentityService::adminList(['page' => 1, 'per_page' => 5]);
        $events = Database::fetchAll(
            "SELECT id, actor_type, actor_id, action, entity_type, entity_id, metadata, created_at FROM audit_logs
             WHERE actor_type = 'user' OR action LIKE 'oauth.%' OR action LIKE 'auth.user%' OR action LIKE 'otp.%' OR action LIKE 'user.%'
             ORDER BY id DESC LIMIT 12"
        );
        return Response::data([
            'stats' => $overview['stats'],
            'series' => $overview['series'],
            'recent_accounts' => $accounts['items'],
            'recent_auth_events' => array_map(fn (array $e) => [
                'id' => (int) $e['id'], 'actor_type' => $e['actor_type'], 'actor_id' => $e['actor_id'], 'action' => $e['action'],
                'entity_type' => $e['entity_type'], 'entity_id' => $e['entity_id'],
                'metadata' => $e['metadata'] !== null ? json_decode((string) $e['metadata'], true) : null,
                'created_at' => $e['created_at'],
            ], $events),
        ]);
    }

    public function otpPreview(Request $req, array $params): Response
    {
        return Response::data(IdentityService::otpDeliveryInfo() + [
            'items' => IdentityService::otpPreview(),
        ]);
    }

    public function accounts(Request $req, array $params): Response
    {
        $result = IdentityService::adminList([
            'search' => $req->queryString('search'),
            'status' => $req->queryString('status'),
            'role' => $req->queryString('role'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ]);
        return Response::data($result['items'], [
            'page' => $result['page'], 'per_page' => $result['per_page'], 'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
        ]);
    }

    public function accountShow(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        return Response::data(IdentityService::adminDetail($user));
    }

    public function accountStatus(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        $body = $req->body();
        $hasStatus = array_key_exists('status', $body);
        $hasRole = array_key_exists('role', $body);
        if (!$hasStatus && !$hasRole) {
            throw ApiException::validation(['status' => ['Provide status and/or role to update.']]);
        }
        $updated = $user;
        if ($hasStatus) {
            $ban = [];
            if ((string) ($body['status'] ?? '') === 'suspended') {
                $ban = [
                    'ban_reason' => $body['ban_reason'] ?? null,
                    'ban_days' => $body['ban_days'] ?? null,
                    'ban_until' => $body['ban_until'] ?? null,
                ];
            }
            $updated = IdentityService::setStatus($user, (string) $body['status'], $this->ownerId($req), $req->ipHash(), $ban);
        }
        if ($hasRole) {
            $updated = IdentityService::setRole($updated, (string) $body['role'], $this->ownerId($req), $req->ipHash());
        }
        return Response::data($updated);
    }

    public function revokeSessions(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        $count = IdentityService::revokeAllSessions((int) $user['id']);
        AuditService::owner($this->ownerId($req), 'user.sessions_revoked', 'arion_user', $user['public_id'], ['count' => $count], $req->ipHash());
        return Response::data(['revoked' => $count]);
    }

    public function revokeTokens(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        OAuthService::revokeAllForUser((int) $user['id']);
        AuditService::owner($this->ownerId($req), 'user.tokens_revoked', 'arion_user', $user['public_id'], [], $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function deleteAccount(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        $confirm = $req->input('confirm');
        if (!is_string($confirm) || $confirm !== $user['username']) {
            throw ApiException::validation(['confirm' => ['Type the exact username to permanently delete this account.']]);
        }
        IdentityService::purgeUser((int) $user['id'], $this->ownerId($req));
        return Response::data(['success' => true]);
    }

    public function clients(Request $req, array $params): Response
    {
        return Response::data(['items' => OAuthService::listClients()]);
    }

    public function updateClient(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) ($params['app_id'] ?? ''));
        $client = OAuthService::updateClientByApp($app, $req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($client);
    }

    public function consents(Request $req, array $params): Response
    {
        $where = ['1 = 1'];
        $params = [];
        $status = $req->queryString('status');
        if ($status === 'active') {
            $where[] = 'uc.revoked_at IS NULL';
        } elseif ($status === 'revoked') {
            $where[] = 'uc.revoked_at IS NOT NULL';
        }
        if (($appId = $req->queryString('app_id')) !== null) {
            $app = AppService::findRaw($appId);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'uc.application_id = ?';
            $params[] = $app['id'];
        }
        if (($search = $req->queryString('search')) !== null) {
            $like = '%' . AppService::escapeLike($search) . '%';
            $where[] = '(u.username LIKE ? OR u.public_id LIKE ? OR u.display_name LIKE ? OR a.name LIKE ?)';
            array_push($params, $like, $like, $like, $like);
        }
        $page = $req->queryInt('page', 1, 1);
        $perPage = $req->queryInt('per_page', 25, 1, 100);
        $whereSql = implode(' AND ', $where);
        $joins = 'FROM user_consents uc JOIN arion_users u ON u.id = uc.user_id JOIN applications a ON a.id = uc.application_id JOIN oauth_clients oc ON oc.id = uc.client_db_id';
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT uc.*, u.public_id AS user_public_id, u.username, u.display_name, u.first_name, u.last_name, u.avatar_path,
                    a.app_id AS app_public_id, a.name AS app_name, a.icon_path, oc.client_id
             {$joins} WHERE {$whereSql} ORDER BY uc.updated_at DESC, uc.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'user' => [
                'user_id' => $r['user_public_id'], 'username' => $r['username'],
                'display_name' => $r['display_name'] ?: trim($r['first_name'] . ' ' . $r['last_name']),
                'avatar_url' => IdentityService::avatarUrl(['public_id' => $r['user_public_id'], 'avatar_path' => $r['avatar_path'], 'display_name' => $r['display_name'], 'username' => $r['username']]),
            ],
            'application' => ['app_id' => $r['app_public_id'], 'name' => $r['app_name'], 'icon_url' => AppService::iconUrl(['app_id' => $r['app_public_id'], 'icon_path' => $r['icon_path']])],
            'client_id' => $r['client_id'],
            'scopes' => json_decode((string) $r['scopes'], true) ?: [],
            'granted_at' => $r['granted_at'],
            'updated_at' => $r['updated_at'],
            'revoked_at' => $r['revoked_at'],
            'status' => $r['revoked_at'] === null ? 'active' : 'revoked',
        ], $rows);
        return Response::data($items, [
            'page' => $page, 'per_page' => $perPage, 'total' => $total, 'total_pages' => (int) ceil($total / max(1, $perPage)),
        ]);
    }

    public function revokeConsent(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $consent = Database::fetch('SELECT * FROM user_consents WHERE id = ?', [$id]);
        if (!$consent) {
            throw ApiException::notFound('Consent record not found.', 'consent_not_found');
        }
        if ($consent['revoked_at'] === null) {
            OAuthService::disconnectUserApp((int) $consent['user_id'], (int) $consent['application_id'], $req->ipHash());
            $user = IdentityService::findById((int) $consent['user_id']);
            AuditService::owner($this->ownerId($req), 'oauth.consent_revoked', 'arion_user', $user['public_id'] ?? (string) $consent['user_id'], ['application_id' => (int) $consent['application_id']], $req->ipHash());
        }
        return Response::data(['success' => true]);
    }

    public function authEvents(Request $req, array $params): Response
    {
        $page = $req->queryInt('page', 1, 1);
        $perPage = $req->queryInt('per_page', 25, 1, 100);
        $where = ["(actor_type = 'user' OR action LIKE 'oauth.%' OR action LIKE 'auth.user%' OR action LIKE 'otp.%' OR action LIKE 'user.%' OR action LIKE 'sdk.identity%' OR action LIKE 'support.%')"];
        $params = [];
        if (($search = $req->queryString('action')) !== null) {
            $where[] = 'action LIKE ?';
            $params[] = '%' . AppService::escapeLike($search) . '%';
        }
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM audit_logs WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT id, actor_type, actor_id, action, entity_type, entity_id, metadata, created_at FROM audit_logs WHERE {$whereSql} ORDER BY id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $r) => [
            'id' => (int) $r['id'], 'actor_type' => $r['actor_type'], 'actor_id' => $r['actor_id'], 'action' => $r['action'],
            'entity_type' => $r['entity_type'], 'entity_id' => $r['entity_id'],
            'metadata' => $r['metadata'] !== null ? json_decode((string) $r['metadata'], true) : null, 'created_at' => $r['created_at'],
        ], $rows);
        return Response::data($items, ['page' => $page, 'per_page' => $perPage, 'total' => $total, 'total_pages' => (int) ceil($total / max(1, $perPage))]);
    }

    public function keys(Request $req, array $params): Response
    {
        return Response::data(['items' => OAuthService::listKeys(), 'jwks_uri' => OAuthService::apiBase() . '/oauth/jwks']);
    }

    public function rotateKeys(Request $req, array $params): Response
    {
        $keys = OAuthService::rotateKey($this->ownerId($req), $req->ipHash());
        return Response::data(['items' => $keys]);
    }
}
