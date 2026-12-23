<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Crypto;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Settings;
use Arion\Core\Validator;

/**
 * OAuth 2.0 / OpenID Connect provider for ARION end-user identity.
 * Public clients only (Android apps): Authorization Code + PKCE S256, rotating refresh tokens, RS256 id_token.
 */
final class OAuthService
{
    public const SCOPES = [
        'openid' => ['label' => 'Confirm your ARION identity', 'description' => 'Share a pseudonymous, app-specific account identifier.', 'required' => true],
        'profile' => ['label' => 'Basic profile', 'description' => 'Share your display name, first and last name, username and avatar.', 'required' => false],
        'profile:city' => ['label' => 'City', 'description' => 'Share the city listed in your ARION profile.', 'required' => false],
        'phone' => ['label' => 'Phone number', 'description' => 'Share your verified phone number with this application.', 'required' => false],
    ];
    public const ALL_SCOPES = ['openid', 'profile', 'profile:city', 'phone'];

    public static function issuer(): string
    {
        $url = trim((string) Env::get('ARION_PUBLIC_URL', ''));
        if ($url === '') {
            $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
            $url = ($https ? 'https://' : 'http://') . ($_SERVER['HTTP_HOST'] ?? 'localhost');
        }
        return rtrim($url, '/');
    }

    public static function apiBase(): string
    {
        return self::issuer() . '/api/v1';
    }

    public static function b64url(string $data): string
    {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    // ───────────────────────────── Clients ─────────────────────────────

    public static function defaultClientId(array $app): string
    {
        return 'arion_app_' . $app['app_id'];
    }

    public static function defaultRedirectUris(array $app): array
    {
        return ['arion-' . strtolower((string) $app['package_name']) . '://oauth/callback'];
    }

    public static function ensureClientForApp(array $app): array
    {
        $row = Database::fetch('SELECT * FROM oauth_clients WHERE application_id = ?', [$app['id']]);
        if ($row) {
            return self::decodeClient($row);
        }
        $clientId = self::defaultClientId($app);
        $redirects = self::defaultRedirectUris($app);
        Database::execute(
            'INSERT INTO oauth_clients (application_id, client_id, name, redirect_uris, allowed_scopes, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, "active", UTC_TIMESTAMP(), UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE name = VALUES(name)',
            [$app['id'], $clientId, $app['name'], json_encode($redirects), json_encode(self::ALL_SCOPES)]
        );
        return self::decodeClient((array) Database::fetch('SELECT * FROM oauth_clients WHERE application_id = ?', [$app['id']]));
    }

    public static function decodeClient(array $row): array
    {
        $row['redirect_uris'] = json_decode((string) $row['redirect_uris'], true) ?: [];
        $row['allowed_scopes'] = json_decode((string) $row['allowed_scopes'], true) ?: [];
        return $row;
    }

    public static function findClientByClientId(string $clientId): ?array
    {
        $row = Database::fetch(
            'SELECT c.*, a.app_id AS app_public_id, a.name AS app_name, a.package_name, a.icon_path, a.status AS app_status, a.id AS app_db_id
             FROM oauth_clients c JOIN applications a ON a.id = c.application_id WHERE c.client_id = ?',
            [$clientId]
        );
        return $row ? self::decodeClient($row) : null;
    }

    public static function requireClientByClientId(string $clientId, bool $oauthError = false): array
    {
        $client = $clientId !== '' ? self::findClientByClientId($clientId) : null;
        if (!$client) {
            if ($oauthError) {
                throw new OAuthException('invalid_client', 'Unknown OAuth client.', null, null, 401);
            }
            throw ApiException::validation(['client_id' => ['Unknown OAuth client.']]);
        }
        return $client;
    }

    public static function clientForApp(int $appDbId): ?array
    {
        $row = Database::fetch('SELECT * FROM oauth_clients WHERE application_id = ?', [$appDbId]);
        return $row ? self::decodeClient($row) : null;
    }

    public static function clientIsActive(array $client): bool
    {
        return ($client['status'] ?? '') === 'active' && ($client['app_status'] ?? 'active') === 'active';
    }

    public static function serializeClient(array $client): array
    {
        return [
            'id' => (int) $client['id'],
            'application_id' => (int) $client['application_id'],
            'app_id' => $client['app_public_id'] ?? null,
            'app_name' => $client['app_name'] ?? $client['name'],
            'client_id' => $client['client_id'],
            'name' => $client['name'],
            'redirect_uris' => $client['redirect_uris'],
            'allowed_scopes' => $client['allowed_scopes'],
            'status' => $client['status'],
            'is_public' => true,
            'created_at' => $client['created_at'],
            'updated_at' => $client['updated_at'],
        ];
    }

    public static function listClients(): array
    {
        $rows = Database::fetchAll(
            'SELECT c.*, a.app_id AS app_public_id, a.name AS app_name, a.package_name, a.icon_path, a.status AS app_status, a.id AS app_db_id
             FROM oauth_clients c JOIN applications a ON a.id = c.application_id ORDER BY a.name'
        );
        $result = [];
        foreach ($rows as $row) {
            $client = self::decodeClient($row);
            $item = self::serializeClient($client);
            $item['package_name'] = $client['package_name'];
            $item['icon_url'] = AppService::iconUrl(['app_id' => $client['app_public_id'], 'icon_path' => $client['icon_path']]);
            $item['active_consents'] = (int) Database::value('SELECT COUNT(*) FROM user_consents WHERE application_id = ? AND revoked_at IS NULL', [$client['application_id']]);
            $item['connected_users'] = (int) Database::value("SELECT COUNT(*) FROM user_app_connections WHERE application_id = ? AND status = 'connected'", [$client['application_id']]);
            $result[] = $item;
        }
        return $result;
    }

    private static function validRedirectUri(string $uri): bool
    {
        if (strlen($uri) > 500 || preg_match('/[\s#]/', $uri)) {
            return false;
        }
        if (!preg_match('/^[a-z][a-z0-9+.\-]*:\/\/[^\s]+$/i', $uri)) {
            return false;
        }
        $scheme = strtolower((string) parse_url($uri, PHP_URL_SCHEME));
        if (in_array($scheme, ['javascript', 'data', 'vbscript', 'file'], true)) {
            return false;
        }
        return true;
    }

    public static function updateClientByApp(array $app, array $data, int $ownerId, string $ipHash): array
    {
        $client = self::ensureClientForApp($app);
        $updates = [];
        if (array_key_exists('redirect_uris', $data)) {
            $uris = $data['redirect_uris'];
            if (!is_array($uris) || $uris === [] || count($uris) > 10) {
                throw ApiException::validation(['redirect_uris' => ['Provide between 1 and 10 redirect URIs.']]);
            }
            $clean = [];
            foreach ($uris as $uri) {
                if (!is_string($uri) || !self::validRedirectUri(trim($uri))) {
                    throw ApiException::validation(['redirect_uris' => ["Invalid redirect URI: " . (is_scalar($uri) ? (string) $uri : 'value') . '. Use a custom scheme such as arion-com.example.app://oauth/callback.']]);
                }
                $clean[] = trim($uri);
            }
            $clean = array_values(array_unique($clean));
            $updates['redirect_uris'] = json_encode($clean, JSON_UNESCAPED_SLASHES);
        }
        if (array_key_exists('allowed_scopes', $data)) {
            $scopes = $data['allowed_scopes'];
            if (!is_array($scopes) || $scopes === []) {
                throw ApiException::validation(['allowed_scopes' => ['Select at least one allowed scope.']]);
            }
            $clean = [];
            foreach ($scopes as $s) {
                if (!is_string($s) || !array_key_exists($s, self::SCOPES)) {
                    throw ApiException::validation(['allowed_scopes' => ['Unknown scope: ' . (is_scalar($s) ? (string) $s : 'value')]]);
                }
                $clean[] = $s;
            }
            if (!in_array('openid', $clean, true)) {
                throw ApiException::validation(['allowed_scopes' => ['The openid scope is required.']]);
            }
            $updates['allowed_scopes'] = json_encode(array_values(array_unique($clean)));
        }
        if (array_key_exists('name', $data)) {
            $v = Validator::validate(['name' => $data['name']], ['name' => 'required|string|min:2|max:120']);
            $updates['name'] = $v['name'];
        }
        if (array_key_exists('status', $data)) {
            if (!in_array($data['status'], ['active', 'disabled'], true)) {
                throw ApiException::validation(['status' => ['Status must be active or disabled.']]);
            }
            $updates['status'] = $data['status'];
        }
        if ($updates === []) {
            throw ApiException::validation(['client' => ['No changes were provided.']]);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $client['id'];
        Database::execute("UPDATE oauth_clients SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        AuditService::owner($ownerId, 'oauth.client_updated', 'oauth_client', $client['client_id'], ['application_id' => $app['app_id'], 'fields' => array_keys($updates)], $ipHash);
        $fresh = self::findClientByClientId((string) $client['client_id']);
        return self::serializeClient($fresh);
    }

    // ───────────────────────────── Signing keys & JWKS ─────────────────────────────

    public static function ensureActiveKey(): array
    {
        $row = Database::fetch('SELECT * FROM oauth_signing_keys WHERE status = "active" ORDER BY id DESC LIMIT 1');
        if ($row) {
            return $row;
        }
        if (!function_exists('openssl_pkey_new')) {
            throw ApiException::serviceUnavailable('OpenSSL extension is required for OIDC signing.', 'oidc_unavailable');
        }
        $resource = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        if ($resource === false || !openssl_pkey_export($resource, $privatePem)) {
            throw ApiException::serviceUnavailable('Unable to generate OIDC signing key.', 'oidc_unavailable');
        }
        $details = openssl_pkey_get_details($resource);
        $kid = 'k_' . bin2hex(random_bytes(6));
        Database::execute(
            'INSERT INTO oauth_signing_keys (kid, alg, public_key, private_key_ciphertext, status, created_at) VALUES (?, "RS256", ?, ?, "active", UTC_TIMESTAMP())',
            [$kid, (string) $details['key'], Crypto::encrypt($privatePem)]
        );
        return (array) Database::fetch('SELECT * FROM oauth_signing_keys WHERE kid = ?', [$kid]);
    }

    public static function listKeys(): array
    {
        self::ensureActiveKey();
        $rows = Database::fetchAll('SELECT id, kid, alg, status, created_at, rotated_at FROM oauth_signing_keys ORDER BY id DESC');
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'], 'kid' => $r['kid'], 'alg' => $r['alg'], 'status' => $r['status'],
            'created_at' => $r['created_at'], 'rotated_at' => $r['rotated_at'],
        ], $rows);
    }

    public static function rotateKey(int $ownerId, string $ipHash): array
    {
        Database::transaction(function () use ($ownerId, $ipHash): void {
            Database::execute('UPDATE oauth_signing_keys SET status = "retired", rotated_at = UTC_TIMESTAMP() WHERE status = "active"');
            $key = self::ensureActiveKey();
            AuditService::owner($ownerId, 'oauth.signing_key_rotated', 'oauth_signing_key', $key['kid'], [], $ipHash);
        });
        return self::listKeys();
    }

    public static function jwks(): array
    {
        $rows = Database::fetchAll('SELECT kid, alg, public_key FROM oauth_signing_keys WHERE status IN ("active","retired")');
        if ($rows === []) {
            self::ensureActiveKey();
            $rows = Database::fetchAll('SELECT kid, alg, public_key FROM oauth_signing_keys WHERE status IN ("active","retired")');
        }
        $keys = [];
        foreach ($rows as $row) {
            $pub = openssl_pkey_get_public((string) $row['public_key']);
            if ($pub === false) {
                continue;
            }
            $d = openssl_pkey_get_details($pub);
            if (!isset($d['rsa']['n'], $d['rsa']['e'])) {
                continue;
            }
            $keys[] = ['kty' => 'RSA', 'use' => 'sig', 'alg' => $row['alg'], 'kid' => $row['kid'], 'n' => self::b64url($d['rsa']['n']), 'e' => self::b64url($d['rsa']['e'])];
        }
        return ['keys' => $keys];
    }

    public static function signJwt(array $claims): string
    {
        $key = self::ensureActiveKey();
        $header = ['alg' => 'RS256', 'typ' => 'JWT', 'kid' => $key['kid']];
        $input = self::b64url(json_encode($header, JSON_UNESCAPED_SLASHES)) . '.' . self::b64url(json_encode($claims, JSON_UNESCAPED_SLASHES));
        $private = openssl_pkey_get_private(Crypto::decrypt((string) $key['private_key_ciphertext']));
        if ($private === false) {
            throw ApiException::serviceUnavailable('OIDC signing key is unavailable.', 'oidc_unavailable');
        }
        openssl_sign($input, $signature, $private, OPENSSL_ALGO_SHA256);
        return $input . '.' . self::b64url($signature);
    }

    // ───────────────────────────── Claims ─────────────────────────────

    public static function pairwiseSub(array $user, string $clientId): string
    {
        return 'sub_' . substr(hash_hmac('sha256', $user['public_id'] . '|' . $clientId, (string) Env::get('ARION_APP_KEY')), 0, 32);
    }

    public static function claimsFor(array $user, array $scopes, string $clientId): array
    {
        $role = in_array($user['role'] ?? 'user', IdentityService::ROLES, true) ? ($user['role'] ?? 'user') : 'user';
        $claims = [
            'sub' => self::pairwiseSub($user, $clientId),
            'role' => $role,
            'is_admin' => $role === 'admin',
        ];
        if (in_array('profile', $scopes, true)) {
            $claims['name'] = $user['display_name'] !== '' ? $user['display_name'] : trim($user['first_name'] . ' ' . $user['last_name']);
            $claims['given_name'] = $user['first_name'];
            $claims['family_name'] = $user['last_name'];
            $claims['preferred_username'] = $user['username'];
            $claims['picture'] = self::issuer() . IdentityService::avatarUrl($user);
            $claims['updated_at'] = strtotime((string) $user['updated_at'] . ' UTC') ?: time();
        }
        if (in_array('profile:city', $scopes, true) && !empty($user['city'])) {
            $claims['city'] = $user['city'];
        }
        if (in_array('phone', $scopes, true)) {
            $claims['phone_number'] = $user['phone'];
            $claims['phone_number_verified'] = $user['phone_verified_at'] !== null;
        }
        return $claims;
    }

    // ───────────────────────────── Authorize / consent ─────────────────────────────

    public static function parseScopes(string $scope, array $allowed): array
    {
        $parts = array_values(array_unique(array_filter(preg_split('/\s+/', trim($scope)) ?: [], fn ($s) => $s !== '')));
        if ($parts === []) {
            $parts = ['openid'];
        }
        foreach ($parts as $part) {
            if (!array_key_exists($part, self::SCOPES)) {
                throw new OAuthException('invalid_scope', "Unknown scope: {$part}.");
            }
            if (!in_array($part, $allowed, true)) {
                throw new OAuthException('invalid_scope', "Scope not allowed for this application: {$part}.");
            }
        }
        if (!in_array('openid', $parts, true)) {
            throw new OAuthException('invalid_scope', 'The openid scope is required.');
        }
        return $parts;
    }

    /** Validate /oauth/authorize query parameters. Throws OAuthException (with redirect info once the redirect URI is trusted). */
    public static function validateAuthorizeParams(array $params): array
    {
        $clientId = is_string($params['client_id'] ?? null) ? trim($params['client_id']) : '';
        $client = $clientId !== '' ? self::findClientByClientId($clientId) : null;
        if (!$client) {
            throw new OAuthException('invalid_client', 'Unknown OAuth client.', null, null, 400);
        }
        if (!self::clientIsActive($client)) {
            throw new OAuthException('unauthorized_client', 'This application is disabled for Login with ARION.', null, null, 400);
        }
        $redirectUri = is_string($params['redirect_uri'] ?? null) ? trim($params['redirect_uri']) : '';
        if ($redirectUri === '' || !in_array($redirectUri, $client['redirect_uris'], true)) {
            throw new OAuthException('invalid_request', 'The redirect_uri is not registered for this application.', null, null, 400);
        }
        $state = is_string($params['state'] ?? null) ? trim($params['state']) : '';
        if ($state === '' || strlen($state) > 255) {
            throw new OAuthException('invalid_request', 'A valid state parameter is required.', $redirectUri, null, 400);
        }
        try {
            $responseType = $params['response_type'] ?? '';
            if ($responseType !== 'code') {
                throw new OAuthException('unsupported_response_type', 'Only response_type=code is supported.', $redirectUri, $state);
            }
            $challenge = is_string($params['code_challenge'] ?? null) ? trim($params['code_challenge']) : '';
            $method = is_string($params['code_challenge_method'] ?? null) ? trim($params['code_challenge_method']) : 'plain';
            if ($challenge === '' || !preg_match('/^[A-Za-z0-9\-_]{43,128}$/', $challenge)) {
                throw new OAuthException('invalid_request', 'A valid PKCE code_challenge is required.', $redirectUri, $state);
            }
            if ($method !== 'S256') {
                throw new OAuthException('invalid_request', 'PKCE code_challenge_method must be S256.', $redirectUri, $state);
            }
            $scopes = self::parseScopes(is_string($params['scope'] ?? null) ? $params['scope'] : 'openid', $client['allowed_scopes']);
            $nonce = is_string($params['nonce'] ?? null) ? trim($params['nonce']) : null;
            if ($nonce !== null && (strlen($nonce) > 128 || !preg_match('/^[A-Za-z0-9\-._~]+$/', $nonce))) {
                throw new OAuthException('invalid_request', 'Invalid nonce value.', $redirectUri, $state);
            }
            return [
                'client' => $client,
                'client_db_id' => (int) $client['id'],
                'application_id' => (int) $client['application_id'],
                'client_id' => $client['client_id'],
                'redirect_uri' => $redirectUri,
                'scopes' => $scopes,
                'state' => $state,
                'nonce' => $nonce === '' ? null : $nonce,
                'code_challenge' => $challenge,
                'code_challenge_method' => 'S256',
            ];
        } catch (OAuthException $e) {
            throw new OAuthException($e->oauthError, $e->getMessage(), $redirectUri, $state);
        }
    }

    public static function buildRedirect(string $redirectUri, array $params): string
    {
        $sep = str_contains($redirectUri, '?') ? '&' : '?';
        return $redirectUri . $sep . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
    }

    public static function findConsent(int $userId, int $appDbId): ?array
    {
        $row = Database::fetch('SELECT * FROM user_consents WHERE user_id = ? AND application_id = ? AND revoked_at IS NULL', [$userId, $appDbId]);
        if (!$row) {
            return null;
        }
        $row['scopes'] = json_decode((string) $row['scopes'], true) ?: [];
        return $row;
    }

    public static function consentCovers(?array $consent, array $scopes): bool
    {
        return $consent !== null && array_diff($scopes, $consent['scopes']) === [];
    }

    public static function consentInfo(array $validated, ?array $user): array
    {
        $client = $validated['client'];
        $consent = $user ? self::findConsent((int) $user['id'], (int) $validated['application_id']) : null;
        $scopes = [];
        foreach ($validated['scopes'] as $scope) {
            $def = self::SCOPES[$scope];
            $scopes[] = ['scope' => $scope, 'label' => $def['label'], 'description' => $def['description'], 'required' => $def['required']];
        }
        return [
            'application' => [
                'app_id' => $client['app_public_id'],
                'name' => $client['app_name'],
                'package_name' => $client['package_name'],
                'icon_url' => AppService::iconUrl(['app_id' => $client['app_public_id'], 'icon_path' => $client['icon_path']]),
            ],
            'client_id' => $client['client_id'],
            'scopes' => $scopes,
            'already_granted' => $consent ? $consent['scopes'] : [],
            'user' => $user ? [
                'display_name' => $user['display_name'] ?: trim($user['first_name'] . ' ' . $user['last_name']),
                'username' => $user['username'],
                'avatar_url' => IdentityService::avatarUrl($user),
            ] : null,
        ];
    }

    public static function issueAuthorizationCode(array $validated, array $user, string $ipHash, ?string $authTime = null): string
    {
        if (($user['status'] ?? '') !== 'active') {
            throw ApiException::forbidden('This ARION account is not available.', 'account_inactive');
        }
        $code = 'ar_ac_' . bin2hex(random_bytes(24));
        Database::execute('DELETE FROM oauth_authorization_codes WHERE expires_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY)');
        Database::execute(
            'INSERT INTO oauth_authorization_codes (code_hash, client_db_id, application_id, user_id, redirect_uri, scopes, nonce, code_challenge, code_challenge_method, auth_time, expires_at, created_at, ip_hash)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, "S256", COALESCE(?, UTC_TIMESTAMP()), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE), UTC_TIMESTAMP(), ?)',
            [
                hash('sha256', $code), $validated['client_db_id'], $validated['application_id'], $user['id'], $validated['redirect_uri'],
                json_encode(array_values($validated['scopes'])), $validated['nonce'], $validated['code_challenge'], $authTime, $ipHash,
            ]
        );
        return $code;
    }

    /** Record consent + connection and return the redirect URL (code or access_denied). */
    public static function decideConsent(array $user, array $validated, string $decision, string $ipHash): string
    {
        if (($user['status'] ?? '') !== 'active') {
            throw ApiException::forbidden('This ARION account is not available.', 'account_inactive');
        }
        if (!in_array($decision, ['approve', 'deny'], true)) {
            throw ApiException::validation(['decision' => ['Decision must be approve or deny.']]);
        }
        if ($decision === 'deny') {
            AuditService::log('user', (string) $user['id'], 'oauth.consent_denied', 'application', $validated['client']['app_public_id'], ['client_id' => $validated['client_id']], $ipHash);
            return self::buildRedirect($validated['redirect_uri'], ['error' => 'access_denied', 'error_description' => 'The user denied the authorization request.', 'state' => $validated['state']]);
        }
        $scopes = $validated['scopes'];
        $code = Database::transaction(function () use ($user, $validated, $scopes, $ipHash): string {
            $existing = Database::fetch('SELECT * FROM user_consents WHERE user_id = ? AND application_id = ? FOR UPDATE', [$user['id'], $validated['application_id']]);
            if ($existing) {
                $previous = $existing['revoked_at'] === null ? (json_decode((string) $existing['scopes'], true) ?: []) : [];
                $merged = array_values(array_unique(array_merge($previous, $scopes)));
                Database::execute(
                    'UPDATE user_consents SET client_db_id = ?, scopes = ?, revoked_at = NULL, granted_at = IF(? IS NULL AND revoked_at IS NOT NULL, UTC_TIMESTAMP(), granted_at), updated_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$validated['client_db_id'], json_encode($merged), $existing['revoked_at'], $existing['id']]
                );
            } else {
                $merged = $scopes;
                Database::execute(
                    'INSERT INTO user_consents (user_id, application_id, client_db_id, scopes, granted_at, updated_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                    [$user['id'], $validated['application_id'], $validated['client_db_id'], json_encode($merged)]
                );
            }
            $conn = Database::fetch('SELECT id FROM user_app_connections WHERE user_id = ? AND application_id = ?', [$user['id'], $validated['application_id']]);
            if ($conn) {
                Database::execute(
                    'UPDATE user_app_connections SET client_db_id = ?, scopes = ?, status = "connected", disconnected_at = NULL, last_connected_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$validated['client_db_id'], json_encode($merged), $conn['id']]
                );
            } else {
                Database::execute(
                    'INSERT INTO user_app_connections (user_id, application_id, client_db_id, scopes, first_connected_at, last_connected_at, status) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), "connected")',
                    [$user['id'], $validated['application_id'], $validated['client_db_id'], json_encode($merged)]
                );
            }
            AuditService::log('user', (string) $user['id'], 'oauth.consent_granted', 'application', $validated['client']['app_public_id'], ['client_id' => $validated['client_id'], 'scopes' => $scopes], $ipHash);
            return self::issueAuthorizationCode($validated, $user, $ipHash);
        });
        return self::buildRedirect($validated['redirect_uri'], ['code' => $code, 'state' => $validated['state']]);
    }

    // ───────────────────────────── Tokens ─────────────────────────────

    private static function accessTtl(): int
    {
        return max(120, min(3600, Env::int('ARION_OAUTH_ACCESS_TTL', 900)));
    }

    private static function refreshTtlDays(): int
    {
        return max(1, min(365, Env::int('ARION_OAUTH_REFRESH_TTL_DAYS', 30)));
    }

    /** Issue access + refresh (+ id_token) tokens. Must be called inside a transaction or standalone. */
    private static function issueTokenSet(array $user, array $client, array $scopes, ?string $nonce, ?int $authCodeId, ?string $familyId, ?string $authTime): array
    {
        $ttl = self::accessTtl();
        $accessPlain = 'ar_at_' . bin2hex(random_bytes(32));
        $accessHash = hash('sha256', $accessPlain);
        $accessId = Database::insert(
            'INSERT INTO oauth_access_tokens (token_hash, client_db_id, application_id, user_id, authorization_code_id, scopes, issued_at, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))',
            [$accessHash, $client['id'], $client['application_id'], $user['id'], $authCodeId, json_encode(array_values($scopes)), $ttl]
        );
        $refreshPlain = 'ar_rt_' . bin2hex(random_bytes(40));
        $family = $familyId ?: Crypto::uuidv4();
        $refreshId = Database::insert(
            'INSERT INTO oauth_refresh_tokens (token_hash, family_id, client_db_id, application_id, user_id, scopes, issued_at, expires_at)
             VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))',
            [hash('sha256', $refreshPlain), $family, $client['id'], $client['application_id'], $user['id'], json_encode(array_values($scopes)), self::refreshTtlDays()]
        );
        $response = [
            'access_token' => $accessPlain,
            'token_type' => 'Bearer',
            'expires_in' => $ttl,
            'refresh_token' => $refreshPlain,
            'scope' => implode(' ', $scopes),
        ];
        if (in_array('openid', $scopes, true)) {
            $now = time();
            $claims = array_merge(self::claimsFor($user, $scopes, $client['client_id']), [
                'iss' => self::issuer(),
                'aud' => $client['client_id'],
                'iat' => $now,
                'exp' => $now + $ttl,
                'auth_time' => $authTime ? (strtotime($authTime . ' UTC') ?: $now) : $now,
            ]);
            if ($nonce !== null) {
                $claims['nonce'] = $nonce;
            }
            $response['id_token'] = self::signJwt($claims);
        }
        return [$response, $refreshId];
    }

    public static function exchangeAuthorizationCode(array $params): array
    {
        $clientId = is_string($params['client_id'] ?? null) ? trim($params['client_id']) : '';
        $client = self::requireClientByClientId($clientId, true);
        if (!self::clientIsActive($client)) {
            throw new OAuthException('invalid_client', 'Client is disabled.', null, null, 401);
        }
        $code = is_string($params['code'] ?? null) ? trim($params['code']) : '';
        $redirectUri = is_string($params['redirect_uri'] ?? null) ? trim($params['redirect_uri']) : '';
        $verifier = is_string($params['code_verifier'] ?? null) ? trim($params['code_verifier']) : '';
        if ($code === '' || $redirectUri === '' || $verifier === '') {
            throw new OAuthException('invalid_request', 'code, redirect_uri and code_verifier are required.');
        }
        if (!preg_match('/^[A-Za-z0-9\-._~]{43,128}$/', $verifier)) {
            throw new OAuthException('invalid_grant', 'Invalid code_verifier format.');
        }
        return Database::transaction(function () use ($client, $code, $redirectUri, $verifier): array {
            $row = Database::fetch('SELECT * FROM oauth_authorization_codes WHERE code_hash = ? FOR UPDATE', [hash('sha256', $code)]);
            if (!$row || (int) $row['client_db_id'] !== (int) $client['id'] || $row['consumed_at'] !== null || strtotime((string) $row['expires_at'] . ' UTC') <= time()) {
                throw new OAuthException('invalid_grant', 'Authorization code is invalid, expired or already used.');
            }
            if (!hash_equals((string) $row['redirect_uri'], $redirectUri)) {
                throw new OAuthException('invalid_grant', 'redirect_uri does not match the authorization request.');
            }
            $expected = self::b64url(hash('sha256', $verifier, true));
            if (($row['code_challenge_method'] ?? '') !== 'S256' || !hash_equals((string) $row['code_challenge'], $expected)) {
                throw new OAuthException('invalid_grant', 'PKCE verification failed.');
            }
            $user = IdentityService::findById((int) $row['user_id']);
            if (!$user || $user['status'] !== 'active') {
                throw new OAuthException('invalid_grant', 'The ARION account is not active.');
            }
            $scopes = json_decode((string) $row['scopes'], true) ?: [];
            $consent = self::findConsent((int) $user['id'], (int) $client['application_id']);
            if (!self::consentCovers($consent, $scopes)) {
                throw new OAuthException('invalid_grant', 'The authorization consent was revoked.');
            }
            Database::execute('UPDATE oauth_authorization_codes SET consumed_at = UTC_TIMESTAMP() WHERE id = ?', [$row['id']]);
            [$response] = self::issueTokenSet($user, $client, $scopes, $row['nonce'] !== null ? (string) $row['nonce'] : null, (int) $row['id'], null, $row['auth_time'] !== null ? (string) $row['auth_time'] : null);
            AuditService::log('user', (string) $user['id'], 'oauth.token_issued', 'oauth_client', $client['client_id'], ['grant' => 'authorization_code', 'scopes' => $scopes], null);
            return $response;
        });
    }

    public static function refreshTokens(array $params): array
    {
        $clientId = is_string($params['client_id'] ?? null) ? trim($params['client_id']) : '';
        $client = self::requireClientByClientId($clientId, true);
        if (!self::clientIsActive($client)) {
            throw new OAuthException('invalid_client', 'Client is disabled.', null, null, 401);
        }
        $token = is_string($params['refresh_token'] ?? null) ? trim($params['refresh_token']) : '';
        if ($token === '') {
            throw new OAuthException('invalid_request', 'refresh_token is required.');
        }
        $result = Database::transaction(function () use ($client, $token): array {
            $row = Database::fetch('SELECT * FROM oauth_refresh_tokens WHERE token_hash = ? FOR UPDATE', [hash('sha256', $token)]);
            if (!$row || (int) $row['client_db_id'] !== (int) $client['id']) {
                throw new OAuthException('invalid_grant', 'Refresh token is invalid.');
            }
            if ($row['revoked_at'] !== null || $row['rotated_at'] !== null) {
                // Signal reuse detection: revocation must be committed outside this failing transaction.
                return ['reuse' => true, 'family_id' => (string) $row['family_id'], 'user_id' => (int) $row['user_id']];
            }
            if (strtotime((string) $row['expires_at'] . ' UTC') <= time()) {
                throw new OAuthException('invalid_grant', 'Refresh token has expired.');
            }
            $user = IdentityService::findById((int) $row['user_id']);
            if (!$user || $user['status'] !== 'active') {
                throw new OAuthException('invalid_grant', 'The ARION account is not active.');
            }
            $tokenScopes = json_decode((string) $row['scopes'], true) ?: [];
            $consent = self::findConsent((int) $user['id'], (int) $client['application_id']);
            if (!$consent) {
                throw new OAuthException('invalid_grant', 'The application connection was revoked.');
            }
            $scopes = array_values(array_intersect($tokenScopes, $consent['scopes'], $client['allowed_scopes']));
            if ($scopes === []) {
                throw new OAuthException('invalid_grant', 'No scopes remain authorized for this application.');
            }
            [$response, $newRefreshId] = self::issueTokenSet($user, $client, $scopes, null, null, (string) $row['family_id'], null);
            Database::execute('UPDATE oauth_refresh_tokens SET rotated_at = UTC_TIMESTAMP(), revoked_at = UTC_TIMESTAMP(), replaced_by_id = ? WHERE id = ?', [$newRefreshId, $row['id']]);
            AuditService::log('user', (string) $user['id'], 'oauth.token_refreshed', 'oauth_client', $client['client_id'], ['scopes' => $scopes], null);
            return ['reuse' => false, 'response' => $response];
        });
        if (($result['reuse'] ?? false) === true) {
            $familyId = (string) $result['family_id'];
            $userId = (int) $result['user_id'];
            Database::transaction(function () use ($familyId, $userId, $client): void {
                Database::execute('UPDATE oauth_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE family_id = ? AND revoked_at IS NULL', [$familyId]);
                Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND client_db_id = ? AND revoked_at IS NULL', [$userId, $client['id']]);
                AuditService::log('system', (string) $userId, 'oauth.refresh_reuse_detected', 'oauth_client', $client['client_id'], ['family_id' => $familyId], null);
            });
            throw new OAuthException('invalid_grant', 'Refresh token has already been used or revoked.');
        }
        return $result['response'];
    }

    /** @return array{token:array,user:array,client:array,app:array,scopes:array}|null */
    public static function authenticateAccessToken(string $token): ?array
    {
        if ($token === '' || !str_starts_with($token, 'ar_at_')) {
            return null;
        }
        $row = Database::fetch(
            'SELECT t.*, c.client_id, c.status AS client_status, c.redirect_uris, c.allowed_scopes, a.app_id AS app_public_id, a.name AS app_name, a.package_name, a.status AS app_status, a.icon_path
             FROM oauth_access_tokens t JOIN oauth_clients c ON c.id = t.client_db_id JOIN applications a ON a.id = t.application_id
             WHERE t.token_hash = ? LIMIT 1',
            [hash('sha256', $token)]
        );
        if (!$row) {
            return null;
        }
        if ($row['revoked_at'] !== null || strtotime((string) $row['expires_at'] . ' UTC') <= time()) {
            return null;
        }
        if ($row['client_status'] !== 'active' || $row['app_status'] !== 'active') {
            return null;
        }
        $user = IdentityService::findById((int) $row['user_id']);
        if (!$user || $user['status'] !== 'active') {
            return null;
        }
        $scopes = json_decode((string) $row['scopes'], true) ?: [];
        $consent = self::findConsent((int) $user['id'], (int) $row['application_id']);
        if (!self::consentCovers($consent, $scopes)) {
            return null;
        }
        $client = [
            'id' => (int) $row['client_db_id'], 'application_id' => (int) $row['application_id'], 'client_id' => $row['client_id'],
            'client_status' => $row['client_status'], 'redirect_uris' => json_decode((string) $row['redirect_uris'], true) ?: [],
            'allowed_scopes' => json_decode((string) $row['allowed_scopes'], true) ?: [],
            'app_public_id' => $row['app_public_id'], 'app_name' => $row['app_name'], 'package_name' => $row['package_name'],
            'app_status' => $row['app_status'], 'icon_path' => $row['icon_path'],
        ];
        return [
            'token' => ['id' => (int) $row['id'], 'scopes' => $scopes, 'issued_at' => $row['issued_at'], 'expires_at' => $row['expires_at']],
            'user' => $user,
            'client' => $client,
            'app' => ['id' => (int) $row['application_id'], 'app_id' => $row['app_public_id'], 'name' => $row['app_name'], 'package_name' => $row['package_name']],
            'scopes' => $scopes,
        ];
    }

    public static function userinfo(array $ctx): array
    {
        return self::claimsFor($ctx['user'], $ctx['token']['scopes'], $ctx['client']['client_id']);
    }

    public static function revoke(array $params, string $ipHash): void
    {
        $clientId = is_string($params['client_id'] ?? null) ? trim($params['client_id']) : '';
        $client = self::requireClientByClientId($clientId, true);
        $token = is_string($params['token'] ?? null) ? trim($params['token']) : '';
        if ($token === '') {
            return;
        }
        $hash = hash('sha256', $token);
        $access = Database::fetch('SELECT * FROM oauth_access_tokens WHERE token_hash = ? AND client_db_id = ?', [$hash, $client['id']]);
        if ($access && $access['revoked_at'] === null) {
            Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE id = ?', [$access['id']]);
            AuditService::log('user', (string) $access['user_id'], 'oauth.token_revoked', 'oauth_client', $client['client_id'], ['type' => 'access'], $ipHash);
            return;
        }
        $refresh = Database::fetch('SELECT * FROM oauth_refresh_tokens WHERE token_hash = ? AND client_db_id = ?', [$hash, $client['id']]);
        if ($refresh && $refresh['revoked_at'] === null) {
            Database::transaction(function () use ($refresh, $client, $ipHash): void {
                Database::execute('UPDATE oauth_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE family_id = ? AND revoked_at IS NULL', [$refresh['family_id']]);
                Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND client_db_id = ? AND revoked_at IS NULL', [$refresh['user_id'], $client['id']]);
                AuditService::log('user', (string) $refresh['user_id'], 'oauth.token_revoked', 'oauth_client', $client['client_id'], ['type' => 'refresh_family'], $ipHash);
            });
        }
    }

    public static function revokeAllForUser(int $userId): void
    {
        Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [$userId]);
        Database::execute('UPDATE oauth_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [$userId]);
    }

    public static function revokeTokensForUserApp(int $userId, int $appDbId, ?string $ipHash = null, ?string $actorType = 'owner', ?int $actorId = null): int
    {
        $access = Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ? AND revoked_at IS NULL', [$userId, $appDbId]);
        $refresh = Database::execute('UPDATE oauth_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ? AND revoked_at IS NULL', [$userId, $appDbId]);
        if ($access + $refresh > 0) {
            AuditService::log($actorType ?? 'system', $actorId !== null ? (string) $actorId : (string) $userId, 'oauth.tokens_revoked', 'application', (string) $appDbId, ['user_id' => $userId], $ipHash);
        }
        return $access + $refresh;
    }

    public static function disconnectUserApp(int $userId, int $appDbId, string $ipHash): void
    {
        Database::transaction(function () use ($userId, $appDbId, $ipHash): void {
            $consent = Database::fetch('SELECT id FROM user_consents WHERE user_id = ? AND application_id = ?', [$userId, $appDbId]);
            if ($consent) {
                Database::execute('UPDATE user_consents SET revoked_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?', [$consent['id']]);
            }
            Database::execute('UPDATE user_app_connections SET status = "disconnected", disconnected_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ?', [$userId, $appDbId]);
            Database::execute('UPDATE oauth_access_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ? AND revoked_at IS NULL', [$userId, $appDbId]);
            Database::execute('UPDATE oauth_refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ? AND revoked_at IS NULL', [$userId, $appDbId]);
            Database::execute('UPDATE installations SET arion_user_id = NULL WHERE application_id = ? AND arion_user_id = ?', [$appDbId, $userId]);
            Database::execute('UPDATE oauth_authorization_codes SET consumed_at = UTC_TIMESTAMP() WHERE user_id = ? AND application_id = ? AND consumed_at IS NULL', [$userId, $appDbId]);
            $app = Database::fetch('SELECT app_id FROM applications WHERE id = ?', [$appDbId]);
            AuditService::log('user', (string) $userId, 'oauth.app_disconnected', 'application', $app['app_id'] ?? (string) $appDbId, ['application_id' => $appDbId], $ipHash);
        });
    }

    // ───────────────────────────── Discovery & logout helpers ─────────────────────────────

    public static function discovery(): array
    {
        $issuer = self::issuer();
        $api = self::apiBase();
        return [
            'issuer' => $issuer,
            'authorization_endpoint' => $api . '/oauth/authorize',
            'token_endpoint' => $api . '/oauth/token',
            'userinfo_endpoint' => $api . '/oauth/userinfo',
            'jwks_uri' => $api . '/oauth/jwks',
            'revocation_endpoint' => $api . '/oauth/revoke',
            'end_session_endpoint' => $api . '/oauth/logout',
            'response_types_supported' => ['code'],
            'response_modes_supported' => ['query'],
            'grant_types_supported' => ['authorization_code', 'refresh_token'],
            'subject_types_supported' => ['pairwise'],
            'id_token_signing_alg_values_supported' => ['RS256'],
            'scopes_supported' => self::ALL_SCOPES,
            'token_endpoint_auth_methods_supported' => ['none'],
            'revocation_endpoint_auth_methods_supported' => ['none'],
            'code_challenge_methods_supported' => ['S256'],
            'claims_supported' => ['sub', 'iss', 'aud', 'exp', 'iat', 'auth_time', 'nonce', 'name', 'given_name', 'family_name', 'preferred_username', 'picture', 'updated_at', 'city', 'phone_number', 'phone_number_verified'],
            'service_documentation' => $issuer . '/owner/docs/?slug=identity-and-sso',
        ];
    }

    public static function safePostLogoutRedirect(?string $uri, ?string $clientId): ?string
    {
        if ($uri === null || $uri === '' || $clientId === null || $clientId === '') {
            return null;
        }
        $client = self::findClientByClientId($clientId);
        if (!$client) {
            return null;
        }
        return in_array($uri, $client['redirect_uris'], true) ? $uri : null;
    }
}
