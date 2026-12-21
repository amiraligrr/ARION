<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Crypto;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Settings;
use Arion\Core\Validator;

final class AuthService
{
    public const SESSION_COOKIE = 'arion_session';

    public static function cookieSecure(): bool
    {
        return Env::bool('ARION_COOKIE_SECURE', false);
    }

    public static function validatePasswordPolicy(string $password): void
    {
        $errors = [];
        if (strlen($password) < 10) {
            $errors['password'][] = 'Password must be at least 10 characters long.';
        }
        if (!preg_match('/[A-Za-z]/', $password) || !preg_match('/[0-9]/', $password)) {
            $errors['password'][] = 'Password must contain at least one letter and one digit.';
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
    }

    public static function ownerCount(): int
    {
        return (int) Database::value('SELECT COUNT(*) FROM owners');
    }

    public static function createOwner(string $username, string $name, string $password, ?string $email = null, bool $allowAdditional = false): int
    {
        $username = trim($username);
        if (!preg_match('/^[A-Za-z0-9_.-]{3,80}$/', $username)) {
            throw ApiException::validation(['username' => ['Username must be 3-80 characters of letters, numbers, dot, underscore or dash.']]);
        }
        $data = Validator::validate(
            ['name' => $name],
            ['name' => 'required|string|min:2|max:120']
        );
        $emailNormalized = null;
        if ($email !== null && trim($email) !== '') {
            $emailData = Validator::validate(['email' => trim($email)], ['email' => 'required|email|max:190']);
            $emailNormalized = strtolower($emailData['email']);
        }
        self::validatePasswordPolicy($password);
        if (!self::ownerCount() || $allowAdditional) {
            return Database::insert(
                'INSERT INTO owners (username, email, name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                [$username, $emailNormalized, $data['name'], password_hash($password, PASSWORD_ARGON2ID)]
            );
        }
        throw ApiException::conflict('An owner account already exists. ARION supports exactly one platform owner.', 'owner_exists');
    }

    public static function updateOwnerPasswordByUsername(string $username, string $password): bool
    {
        self::validatePasswordPolicy($password);
        $owner = Database::fetch('SELECT id FROM owners WHERE username = ?', [$username]);
        if (!$owner) {
            return false;
        }
        Database::execute(
            'UPDATE owners SET password_hash = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [password_hash($password, PASSWORD_ARGON2ID), $owner['id']]
        );
        Database::execute('UPDATE owner_sessions SET revoked_at = UTC_TIMESTAMP() WHERE owner_id = ? AND revoked_at IS NULL', [$owner['id']]);
        return true;
    }

    /**
     * @return array{owner:array,session:array,token:string,csrf_token:string,expires_at:string}
     */
    public static function login(string $login, string $password, string $ipHash, string $userAgent): array
    {
        $login = trim($login);
        $loginKey = strtolower($login);
        $maxAttempts = (int) Settings::get('security.login_max_attempts', 5);
        $windowMinutes = max(1, min(1440, (int) Settings::get('security.login_window_minutes', 15)));

        $failed = (int) Database::value(
            "SELECT COUNT(*) FROM login_attempts
             WHERE email = ? AND ip_hash = ? AND success = 0 AND attempted_at > (UTC_TIMESTAMP() - INTERVAL {$windowMinutes} MINUTE)",
            [$loginKey, $ipHash]
        );
        if ($failed >= $maxAttempts) {
            throw new ApiException(429, 'too_many_attempts', 'Too many failed login attempts. Please try again later.', [
                'retry_after_minutes' => $windowMinutes,
            ], ['Retry-After' => (string) ($windowMinutes * 60)]);
        }

        $owner = Database::fetch(
            'SELECT * FROM owners WHERE username = ? OR (email IS NOT NULL AND email = ?) LIMIT 1',
            [$login, $loginKey]
        );
        $valid = $owner !== null && password_verify($password, (string) $owner['password_hash']);

        if (!$valid) {
            Database::execute(
                'INSERT INTO login_attempts (email, ip_hash, success, attempted_at) VALUES (?, ?, 0, UTC_TIMESTAMP())',
                [$loginKey, $ipHash]
            );
            AuditService::log('owner', $owner ? (string) $owner['id'] : null, 'auth.login_failed', 'owner', $owner ? (string) $owner['id'] : null, ['login' => $loginKey], $ipHash);
            throw ApiException::unauthorized('Invalid username or password.', 'invalid_credentials');
        }

        if (password_needs_rehash((string) $owner['password_hash'], PASSWORD_ARGON2ID)) {
            Database::execute('UPDATE owners SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_ARGON2ID), $owner['id']]);
        }

        $hours = max(1, min(720, Env::int('ARION_SESSION_HOURS', (int) Settings::get('security.session_lifetime_hours', 24))));
        $token = Crypto::randomToken(32);
        $csrf = Crypto::randomToken(32);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + $hours * 3600);

        $sessionId = Database::insert(
            'INSERT INTO owner_sessions (owner_id, token_hash, csrf_token, ip_hash, user_agent, created_at, last_seen_at, expires_at)
             VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?)',
            [$owner['id'], hash('sha256', $token), $csrf, $ipHash, substr($userAgent, 0, 255), $expiresAt]
        );
        Database::execute('UPDATE owners SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [$owner['id']]);
        Database::execute(
            'INSERT INTO login_attempts (email, ip_hash, success, attempted_at) VALUES (?, ?, 1, UTC_TIMESTAMP())',
            [$loginKey, $ipHash]
        );

        AuditService::log('owner', (string) $owner['id'], 'auth.login', 'owner', (string) $owner['id'], [], $ipHash);

        return [
            'owner' => self::publicOwner($owner),
            'session' => ['id' => $sessionId, 'expires_at' => $expiresAt],
            'token' => $token,
            'csrf_token' => $csrf,
            'expires_at' => $expiresAt,
        ];
    }

    /** @return array{owner:array,session:array}|null */
    public static function authenticate(?string $token): ?array
    {
        if ($token === null || $token === '') {
            return null;
        }
        $row = Database::fetch(
            'SELECT s.id AS session_id, s.owner_id, s.csrf_token, s.expires_at, s.last_seen_at, s.revoked_at, s.created_at AS session_created_at,
                    s.user_agent, s.ip_hash,
                    o.username, o.email, o.name, o.last_login_at, o.created_at AS owner_created_at
             FROM owner_sessions s
             JOIN owners o ON o.id = s.owner_id
             WHERE s.token_hash = ? LIMIT 1',
            [hash('sha256', $token)]
        );
        if (!$row) {
            return null;
        }
        if ($row['revoked_at'] !== null || strtotime((string) $row['expires_at'] . ' UTC') <= time()) {
            return null;
        }
        if (strtotime((string) $row['last_seen_at'] . ' UTC') < time() - 300) {
            Database::execute('UPDATE owner_sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [$row['session_id']]);
        }
        return [
            'owner' => [
                'id' => (int) $row['owner_id'],
                'username' => $row['username'],
                'email' => $row['email'],
                'name' => $row['name'],
                'last_login_at' => $row['last_login_at'],
                'created_at' => $row['owner_created_at'],
            ],
            'session' => [
                'id' => (int) $row['session_id'],
                'csrf_token' => $row['csrf_token'],
                'expires_at' => $row['expires_at'],
                'created_at' => $row['session_created_at'],
                'user_agent' => $row['user_agent'],
            ],
        ];
    }

    public static function logout(int $sessionId, int $ownerId, ?string $ipHash = null): void
    {
        Database::execute('UPDATE owner_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND owner_id = ?', [$sessionId, $ownerId]);
        AuditService::log('owner', (string) $ownerId, 'auth.logout', 'owner', (string) $ownerId, [], $ipHash);
    }

    public static function changePassword(int $ownerId, int $currentSessionId, string $currentPassword, string $newPassword, ?string $ipHash = null): void
    {
        $owner = Database::fetch('SELECT * FROM owners WHERE id = ?', [$ownerId]);
        if (!$owner || !password_verify($currentPassword, (string) $owner['password_hash'])) {
            throw ApiException::validation(['current_password' => ['Current password is incorrect.']]);
        }
        if (password_verify($newPassword, (string) $owner['password_hash'])) {
            throw ApiException::validation(['new_password' => ['New password must differ from the current password.']]);
        }
        self::validatePasswordPolicy($newPassword);
        Database::execute(
            'UPDATE owners SET password_hash = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [password_hash($newPassword, PASSWORD_ARGON2ID), $ownerId]
        );
        Database::execute(
            'UPDATE owner_sessions SET revoked_at = UTC_TIMESTAMP() WHERE owner_id = ? AND id <> ? AND revoked_at IS NULL',
            [$ownerId, $currentSessionId]
        );
        AuditService::log('owner', (string) $ownerId, 'auth.password_changed', 'owner', (string) $ownerId, [], $ipHash);
    }

    public static function listSessions(int $ownerId, int $currentSessionId): array
    {
        $rows = Database::fetchAll(
            'SELECT id, ip_hash, user_agent, created_at, last_seen_at, expires_at, revoked_at
             FROM owner_sessions WHERE owner_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY last_seen_at DESC',
            [$ownerId]
        );
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'user_agent' => $r['user_agent'],
            'created_at' => $r['created_at'],
            'last_seen_at' => $r['last_seen_at'],
            'expires_at' => $r['expires_at'],
            'is_current' => (int) $r['id'] === $currentSessionId,
        ], $rows);
    }

    public static function revokeSession(int $ownerId, int $sessionId, ?string $ipHash = null): void
    {
        $changed = Database::execute(
            'UPDATE owner_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND owner_id = ? AND revoked_at IS NULL',
            [$sessionId, $ownerId]
        );
        if ($changed === 0) {
            throw ApiException::notFound('Session not found.');
        }
        AuditService::log('owner', (string) $ownerId, 'auth.session_revoked', 'owner_session', (string) $sessionId, [], $ipHash);
    }

    public static function updateProfile(int $ownerId, array $data, ?string $ipHash = null): array
    {
        $username = trim((string) ($data['username'] ?? ''));
        if (!preg_match('/^[A-Za-z0-9_.-]{3,80}$/', $username)) {
            throw ApiException::validation(['username' => ['Username must be 3-80 characters of letters, numbers, dot, underscore or dash.']]);
        }
        $validated = Validator::validate($data, [
            'name' => 'required|string|min:2|max:120',
            'email' => 'nullable|email|max:190',
        ]);
        $email = isset($validated['email']) ? strtolower($validated['email']) : null;
        $existing = Database::fetch('SELECT id FROM owners WHERE username = ? AND id <> ?', [$username, $ownerId]);
        if ($existing) {
            throw ApiException::conflict('That username is already in use.', 'username_taken');
        }
        if ($email !== null) {
            $existingEmail = Database::fetch('SELECT id FROM owners WHERE email = ? AND id <> ?', [$email, $ownerId]);
            if ($existingEmail) {
                throw ApiException::conflict('That email address is already in use.', 'email_taken');
            }
        }
        Database::execute(
            'UPDATE owners SET name = ?, username = ?, email = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$validated['name'], $username, $email, $ownerId]
        );
        AuditService::log('owner', (string) $ownerId, 'owner.profile_updated', 'owner', (string) $ownerId, [], $ipHash);
        $owner = Database::fetch('SELECT id, username, email, name, last_login_at, created_at FROM owners WHERE id = ?', [$ownerId]);
        return self::publicOwner($owner);
    }

    public static function publicOwner(array $owner): array
    {
        return [
            'id' => (int) $owner['id'],
            'username' => $owner['username'] ?? null,
            'email' => $owner['email'] ?? null,
            'name' => $owner['name'],
            'last_login_at' => $owner['last_login_at'] ?? null,
            'created_at' => $owner['created_at'] ?? null,
        ];
    }

    public static function cookieOptions(int $expiresTimestamp): array
    {
        return [
            'expires' => $expiresTimestamp,
            'path' => '/',
            'httponly' => true,
            'secure' => self::cookieSecure(),
            'samesite' => 'Lax',
        ];
    }

    public static function clearCookie(): void
    {
        setcookie(self::SESSION_COOKIE, '', [
            'expires' => time() - 3600,
            'path' => '/',
            'httponly' => true,
            'secure' => self::cookieSecure(),
            'samesite' => 'Lax',
        ]);
    }
}
