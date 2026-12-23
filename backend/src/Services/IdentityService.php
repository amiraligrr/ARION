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
 * Central ARION end-user account system (domain 3). Completely separate from owner auth and app client keys.
 */
final class IdentityService
{
    public const USER_COOKIE = 'arion_user_session';
    public const RESERVED_USERNAMES = ['admin', 'administrator', 'owner', 'amiraligrr', 'arion', 'support', 'root', 'system', 'official', 'help', 'api', 'security', 'moderator', 'staff'];
    public const GENDERS = ['male', 'female'];
    public const ROLES = ['user', 'admin'];
    public const VERIFICATION_TOKEN_TTL_MINUTES = 20;

    // ───────────────────────────── Phone & helpers ─────────────────────────────

    public static function normalizePhone(mixed $raw): string
    {
        if (!is_string($raw)) {
            throw ApiException::validation(['phone' => ['Phone number is required.']]);
        }
        $map = ['۰' => '0', '۱' => '1', '۲' => '2', '۳' => '3', '۴' => '4', '۵' => '5', '۶' => '6', '۷' => '7', '۸' => '8', '۹' => '9', '٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9'];
        $value = strtr(trim($raw), $map);
        $value = preg_replace('/[\s\-().]/', '', $value) ?? '';
        if (str_starts_with($value, '+98')) {
            $rest = substr($value, 3);
        } elseif (str_starts_with($value, '0098')) {
            $rest = substr($value, 4);
        } elseif (str_starts_with($value, '98') && strlen($value) === 12) {
            $rest = substr($value, 2);
        } elseif (str_starts_with($value, '0') && strlen($value) === 11) {
            $rest = substr($value, 1);
        } elseif (strlen($value) === 10) {
            $rest = $value;
        } else {
            $rest = '';
        }
        if (!preg_match('/^9\d{9}$/', $rest)) {
            throw ApiException::validation(['phone' => ['Enter a valid Iranian mobile number, e.g. 09123456789.']]);
        }
        return '+98' . $rest;
    }

    public static function maskPhone(string $phone): string
    {
        return strlen($phone) > 7 ? substr($phone, 0, 6) . '***' . substr($phone, -2) : $phone;
    }

    public static function validatePasswordPolicy(string $password): void
    {
        $min = max(8, (int) Settings::get('identity.password_min_length', 8));
        $errors = [];
        if (strlen($password) < $min) {
            $errors['password'][] = "Password must be at least {$min} characters long.";
        }
        if (!preg_match('/[A-Za-z]/', $password) || !preg_match('/[0-9]/', $password)) {
            $errors['password'][] = 'Password must contain at least one letter and one digit.';
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
    }

    public static function privacy(array $user): array
    {
        $defaults = ['leaderboard_opt_in' => false, 'public_profile' => true];
        $decoded = isset($user['privacy']) && $user['privacy'] !== null ? json_decode((string) $user['privacy'], true) : [];
        return array_merge($defaults, is_array($decoded) ? $decoded : []);
    }

    public static function avatarUrl(array $user): string
    {
        if (!empty($user['avatar_path'])) {
            return '/uploads/' . ltrim((string) $user['avatar_path'], '/');
        }
        return '/api/v1/users/' . rawurlencode((string) $user['public_id']) . '/avatar';
    }

    public static function avatarSvg(array $user): string
    {
        $palettes = [['#7c3aed', '#00d9ff'], ['#a855f7', '#c084fc'], ['#6366f1', '#38bdf8'], ['#8b5cf6', '#a3f7e5'], ['#9333ea', '#60a5fa']];
        $palette = $palettes[crc32((string) $user['public_id']) % count($palettes)];
        $name = trim((string) ($user['display_name'] ?: $user['username'])) ?: 'A';
        $initial = htmlspecialchars(mb_strtoupper(mb_substr($name, 0, 1)), ENT_QUOTES | ENT_XML1, 'UTF-8');
        return '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' . $palette[0] . '"/><stop offset="1" stop-color="' . $palette[1] . '"/></linearGradient></defs><rect width="256" height="256" rx="128" fill="url(#g)"/><text x="128" y="166" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="112" font-weight="800" fill="#ffffff">' . $initial . '</text></svg>';
    }

    public static function serialize(array $user, bool $self = false, bool $admin = false): array
    {
        $privacy = self::privacy($user);
        $data = [
            'id' => (int) $user['id'],
            'user_id' => $user['public_id'],
            'username' => $user['username'],
            'first_name' => $user['first_name'],
            'last_name' => $user['last_name'],
            'display_name' => $user['display_name'] !== '' ? $user['display_name'] : trim($user['first_name'] . ' ' . $user['last_name']),
            'full_name' => trim($user['first_name'] . ' ' . $user['last_name']),
            'avatar_url' => self::avatarUrl($user),
            'city' => $user['city'],
            'gender' => $user['gender'],
            'phone_verified' => $user['phone_verified_at'] !== null,
            'points_balance' => (int) $user['points_balance'],
            'role' => $user['role'] ?? 'user',
            'is_admin' => ($user['role'] ?? 'user') === 'admin',
            'created_at' => $user['created_at'],
        ];
        if ($self || $admin) {
            $data['phone'] = $user['phone'];
            $data['privacy'] = $privacy;
            $data['status'] = $user['status'];
            $data['last_login_at'] = $user['last_login_at'] ?? null;
            $data['deletion_requested_at'] = $user['deletion_requested_at'] ?? null;
        }
        if ($admin) {
            $ban = self::banInfo($user);
            $data['is_banned'] = $ban['banned'];
            $data['ban_reason'] = $ban['reason'];
            $data['ban_until'] = $ban['banned_until'];
            $data['banned_at'] = $ban['banned_at'];
            $data['ban_permanent'] = $ban['permanent'];
        }
        return $data;
    }

    /** @return array{banned:bool,permanent:bool,banned_until:?string,banned_at:?string,reason:?string} */
    public static function banInfo(array $user, bool $includeReason = true): array
    {
        $banned = ($user['status'] ?? '') === 'suspended';
        $until = $banned && !empty($user['ban_until']) ? (string) $user['ban_until'] : null;
        $info = [
            'banned' => $banned,
            'permanent' => $banned && $until === null,
            'banned_until' => $until,
            'banned_at' => $banned && !empty($user['banned_at']) ? (string) $user['banned_at'] : null,
        ];
        if ($includeReason) {
            $info['reason'] = $banned ? (string) ($user['ban_reason'] ?? '') : null;
        }
        return $info;
    }

    /** Automatically lift a timed ban once its expiry has passed. */
    private static function maybeExpireBan(array $user): array
    {
        if (($user['status'] ?? '') !== 'suspended' || empty($user['ban_until'])) {
            return $user;
        }
        $until = strtotime((string) $user['ban_until'] . ' UTC');
        if ($until !== false && $until <= time()) {
            Database::execute(
                'UPDATE arion_users SET status = "active", ban_reason = NULL, ban_until = NULL, banned_at = NULL, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$user['id']]
            );
            AuditService::log('system', null, 'user.ban_expired', 'arion_user', (string) $user['public_id'], ['username' => $user['username']]);
            $user['status'] = 'active';
            $user['ban_reason'] = null;
            $user['ban_until'] = null;
            $user['banned_at'] = null;
            $user['updated_at'] = gmdate('Y-m-d H:i:s');
        }
        return $user;
    }

    public static function findById(int $id): ?array
    {
        $row = Database::fetch('SELECT * FROM arion_users WHERE id = ?', [$id]);
        return $row ? self::maybeExpireBan($row) : null;
    }

    public static function findByPublicId(string $publicId): ?array
    {
        $row = Database::fetch('SELECT * FROM arion_users WHERE public_id = ?', [$publicId]);
        return $row ? self::maybeExpireBan($row) : null;
    }

    public static function banException(array $user, ?string $banToken = null): ApiException
    {
        $details = [
            'ban' => self::banInfo($user),
            'support' => true,
        ];
        if ($banToken !== null) {
            $details['ban_token'] = $banToken;
        }
        return new ApiException(403, 'account_banned', 'You are banned from using all applications covered by ARION.', $details);
    }

    public static function banToken(array $user): string
    {
        $payload = [
            'uid' => (int) $user['id'],
            'pub' => (string) $user['public_id'],
            'exp' => time() + 86400,
        ];
        $body = rtrim(strtr(base64_encode(json_encode($payload, JSON_UNESCAPED_SLASHES)), '+/', '-_'), '=');
        $sig = hash_hmac('sha256', $body, (string) Env::get('ARION_APP_KEY'));
        return $body . '.' . $sig;
    }

    public static function verifyBanToken(string $token): ?array
    {
        $parts = explode('.', trim($token), 2);
        if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
            return null;
        }
        $expected = hash_hmac('sha256', $parts[0], (string) Env::get('ARION_APP_KEY'));
        if (!hash_equals($expected, $parts[1])) {
            return null;
        }
        $raw = base64_decode(strtr($parts[0], '-_', '+/') . str_repeat('=', (4 - strlen($parts[0]) % 4) % 4), true);
        $payload = $raw !== false ? json_decode($raw, true) : null;
        if (!is_array($payload) || (int) ($payload['exp'] ?? 0) < time()) {
            return null;
        }
        $user = self::findById((int) ($payload['uid'] ?? 0));
        if (!$user || (string) $user['public_id'] !== (string) ($payload['pub'] ?? '') || $user['status'] !== 'suspended') {
            return null;
        }
        return $user;
    }

    /** Submit a support appeal for a banned user (works without an active session). */
    public static function banAppeal(string $token, string $message, string $ipHash): array
    {
        $user = self::verifyBanToken($token);
        if ($user === null) {
            throw ApiException::forbidden('This ban appeal link is invalid or has expired. Sign in again to get a fresh link.', 'invalid_ban_token');
        }
        $message = trim($message);
        if (mb_strlen($message) < 5) {
            throw ApiException::validation(['message' => ['Please write a short message for support (at least 5 characters).']]);
        }
        if (mb_strlen($message) > 4000) {
            throw ApiException::validation(['message' => ['Message must be at most 4000 characters.']]);
        }
        $existing = (int) Database::value(
            "SELECT COUNT(*) FROM support_tickets WHERE user_id = ? AND status = 'open' AND subject LIKE 'Ban appeal%' AND created_at > (UTC_TIMESTAMP() - INTERVAL 1 DAY)",
            [$user['id']]
        );
        if ($existing >= 3) {
            throw ApiException::tooManyRequests(3600, 'You already submitted several ban appeals today. Support will review them as soon as possible.');
        }
        $ticket = SupportService::createTicket($user, [
            'subject' => 'Ban appeal — @' . $user['username'],
            'description' => $message,
            'priority' => 'high',
        ], null, $ipHash);
        return ['submitted' => true, 'ticket_no' => $ticket['ticket_no']];
    }

    public static function findByPhone(string $phone): ?array
    {
        $row = Database::fetch('SELECT * FROM arion_users WHERE phone = ?', [$phone]);
        return $row ? self::maybeExpireBan($row) : null;
    }

    public static function requireByPublicId(string $publicId): array
    {
        $row = self::findByPublicId($publicId);
        if (!$row) {
            throw ApiException::notFound('ARION account not found.', 'user_not_found');
        }
        return $row;
    }

    public static function requireById(int $id): array
    {
        $row = self::findById($id);
        if (!$row) {
            throw ApiException::notFound('ARION account not found.', 'user_not_found');
        }
        return $row;
    }

    // ───────────────────────────── Sessions ─────────────────────────────

    public static function createSession(int $userId, string $ipHash, string $userAgent): array
    {
        $hours = max(1, min(8760, (int) Settings::get('identity.user_session_hours', 720)));
        $token = Crypto::randomToken(32);
        $csrf = Crypto::randomToken(32);
        $expiresAt = gmdate('Y-m-d H:i:s', time() + $hours * 3600);
        $id = Database::insert(
            'INSERT INTO arion_user_sessions (user_id, token_hash, csrf_token, ip_hash, user_agent, created_at, last_seen_at, expires_at)
             VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?)',
            [$userId, hash('sha256', $token), $csrf, $ipHash, substr($userAgent, 0, 255), $expiresAt]
        );
        return ['id' => $id, 'token' => $token, 'csrf_token' => $csrf, 'expires_at' => $expiresAt];
    }

    public static function cookieOptions(int $expiresTimestamp): array
    {
        return ['expires' => $expiresTimestamp, 'path' => '/', 'httponly' => true, 'secure' => AuthService::cookieSecure(), 'samesite' => 'Lax'];
    }

    public static function clearCookie(): void
    {
        setcookie(self::USER_COOKIE, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'secure' => AuthService::cookieSecure(), 'samesite' => 'Lax']);
    }

    /** @return array{user:array,session:array}|null */
    public static function authenticateSession(?string $token): ?array
    {
        if ($token === null || $token === '') {
            return null;
        }
        $row = Database::fetch(
            'SELECT s.id AS session_id, s.user_id, s.csrf_token, s.expires_at, s.last_seen_at, s.revoked_at, s.created_at AS session_created_at,
                    s.user_agent, u.*
             FROM arion_user_sessions s JOIN arion_users u ON u.id = s.user_id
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
            Database::execute('UPDATE arion_user_sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [$row['session_id']]);
        }
        $user = $row;
        unset($user['session_id'], $user['csrf_token'], $user['expires_at'], $user['revoked_at'], $user['session_created_at'], $user['user_agent']);
        $user = self::maybeExpireBan($user);
        return [
            'user' => $user,
            'session' => [
                'id' => (int) $row['session_id'],
                'csrf_token' => $row['csrf_token'],
                'expires_at' => $row['expires_at'],
                'created_at' => $row['session_created_at'],
                'last_seen_at' => $row['last_seen_at'],
                'user_agent' => $row['user_agent'],
            ],
        ];
    }

    public static function listSessions(int $userId, int $currentSessionId): array
    {
        $rows = Database::fetchAll(
            'SELECT id, ip_hash, user_agent, created_at, last_seen_at, expires_at
             FROM arion_user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY last_seen_at DESC',
            [$userId]
        );
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'user_agent' => $r['user_agent'],
            'device' => self::describeAgent((string) $r['user_agent']),
            'created_at' => $r['created_at'],
            'last_seen_at' => $r['last_seen_at'],
            'expires_at' => $r['expires_at'],
            'is_current' => (int) $r['id'] === $currentSessionId,
        ], $rows);
    }

    public static function describeAgent(string $ua): string
    {
        if ($ua === '') {
            return 'Unknown device';
        }
        if (preg_match('/Android/i', $ua)) {
            return 'Android device';
        }
        if (preg_match('/iPhone|iPad/i', $ua)) {
            return 'iOS device';
        }
        if (preg_match('/Windows/i', $ua)) {
            return 'Windows browser';
        }
        if (preg_match('/Macintosh|Mac OS/i', $ua)) {
            return 'macOS browser';
        }
        if (preg_match('/Linux/i', $ua)) {
            return 'Linux browser';
        }
        return 'Browser session';
    }

    public static function revokeSession(int $userId, int $sessionId): bool
    {
        return Database::execute(
            'UPDATE arion_user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ? AND revoked_at IS NULL',
            [$sessionId, $userId]
        ) > 0;
    }

    public static function revokeAllSessions(int $userId, ?int $exceptSessionId = null): int
    {
        if ($exceptSessionId !== null) {
            return Database::execute('UPDATE arion_user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND id <> ? AND revoked_at IS NULL', [$userId, $exceptSessionId]);
        }
        return Database::execute('UPDATE arion_user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [$userId]);
    }

    // ───────────────────────────── OTP & registration ─────────────────────────────

    private static function otpHash(string $phone, string $purpose, string $code): string
    {
        return hash_hmac('sha256', $purpose . '|' . $phone . '|' . $code, (string) Env::get('ARION_APP_KEY'));
    }

    public static function lookup(string $rawPhone): array
    {
        $phone = self::normalizePhone($rawPhone);
        $user = self::findByPhone($phone);
        return ['phone' => $phone, 'exists' => $user !== null];
    }

    public static function otpDeliveryMode(): string
    {
        return (string) Settings::get('identity.otp_delivery_mode', 'sms') === 'onscreen' ? 'onscreen' : 'sms';
    }

    public static function otpDebugAutofill(): bool
    {
        return (bool) Settings::get('identity.otp_debug_autofill', true);
    }

    /** @return array{mode:string,sms_configured:bool,debug_mode:bool,debug_autofill:bool,auto_fallback:bool} */
    public static function otpDeliveryInfo(): array
    {
        $debugMode = SmsService::devCodeEnabled();
        return [
            'mode' => self::otpDeliveryMode(),
            'sms_configured' => SmsService::isConfigured(),
            'debug_mode' => $debugMode,
            'debug_autofill' => $debugMode && self::otpDebugAutofill(),
            'auto_fallback' => self::otpDeliveryMode() !== 'onscreen'
                && !SmsService::isConfigured()
                && !SmsService::isProduction(),
        ];
    }

    public static function requestOtp(string $rawPhone, string $purpose, string $ipHash): array
    {
        if (!in_array($purpose, ['register', 'reset'], true)) {
            throw ApiException::validation(['purpose' => ['Purpose must be register or reset.']]);
        }
        $phone = self::normalizePhone($rawPhone);
        // Non-production environments without a configured SMS provider automatically fall back
        // to on-screen verification. Production requires the explicit owner-controlled toggle.
        $onscreen = self::otpDeliveryMode() === 'onscreen'
            || (!SmsService::isConfigured() && !SmsService::isProduction());
        if ($purpose === 'reset' && $onscreen) {
            throw ApiException::forbidden('Password recovery is temporarily disabled while on-screen verification is active.', 'password_reset_disabled');
        }
        if ($purpose === 'register') {
            if (Settings::get('identity.allow_registration', true) !== true) {
                throw ApiException::forbidden('New ARION account registration is currently disabled.', 'registration_disabled');
            }
            if (self::findByPhone($phone)) {
                throw ApiException::conflict('An ARION account with this phone number already exists. Please sign in.', 'account_exists');
            }
        }
        $ttl = max(2, min(30, (int) Settings::get('identity.otp_ttl_minutes', 5)));
        $resend = max(15, min(600, (int) Settings::get('identity.otp_resend_seconds', 60)));
        $maxPerHour = max(1, min(30, (int) Settings::get('identity.otp_max_per_hour', 5)));
        $maxAttempts = max(3, min(10, (int) Settings::get('identity.otp_max_attempts', 5)));

        $latest = Database::fetch('SELECT id, created_at FROM phone_verifications WHERE phone = ? AND purpose = ? ORDER BY id DESC LIMIT 1', [$phone, $purpose]);
        if ($latest) {
            $age = time() - strtotime((string) $latest['created_at'] . ' UTC');
            if ($age < $resend) {
                throw new ApiException(429, 'otp_cooldown', 'Please wait before requesting another code.', ['retry_after' => $resend - $age]);
            }
        }
        $countPhone = (int) Database::value('SELECT COUNT(*) FROM phone_verifications WHERE phone = ? AND created_at > (UTC_TIMESTAMP() - INTERVAL 1 HOUR)', [$phone]);
        if ($countPhone >= $maxPerHour) {
            throw new ApiException(429, 'otp_rate_limited', 'Too many verification codes requested for this number. Try again later.', ['retry_after' => 900]);
        }
        $ipCount = (int) Database::value('SELECT COUNT(*) FROM phone_verifications WHERE ip_hash = ? AND created_at > (UTC_TIMESTAMP() - INTERVAL 1 HOUR)', [$ipHash]);
        if ($ipCount >= $maxPerHour * 3) {
            throw new ApiException(429, 'otp_rate_limited', 'Too many verification codes requested. Try again later.', ['retry_after' => 900]);
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        Database::execute('UPDATE phone_verifications SET consumed_at = UTC_TIMESTAMP() WHERE phone = ? AND purpose = ? AND consumed_at IS NULL', [$phone, $purpose]);
        $id = Database::insert(
            'INSERT INTO phone_verifications (phone, purpose, code_hash, onscreen_code, expires_at, max_attempts, created_at, ip_hash)
             VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE), ?, UTC_TIMESTAMP(), ?)',
            [$phone, $purpose, self::otpHash($phone, $purpose, $code), $onscreen ? $code : null, $ttl, $maxAttempts, $ipHash]
        );
        if (!$onscreen) {
            try {
                SmsService::sendOtp($phone, $code, $ttl);
            } catch (\Throwable $e) {
                Database::execute('DELETE FROM phone_verifications WHERE id = ?', [$id]);
                throw $e;
            }
        }
        AuditService::log('user', null, 'otp.requested', 'phone_verification', (string) $id, ['purpose' => $purpose, 'phone_masked' => self::maskPhone($phone), 'delivery' => $onscreen ? 'onscreen' : 'sms'], $ipHash);
        $result = ['sent' => true, 'phone' => $phone, 'expires_in' => $ttl * 60, 'resend_after' => $resend, 'delivery' => $onscreen ? 'onscreen' : 'sms'];
        if ($onscreen) {
            $result['onscreen_code'] = $code;
            $result['autofill'] = true;
        } elseif (SmsService::devCodeEnabled()) {
            $result['debug_code'] = $code; // development-only log provider; never present in production
            $result['autofill'] = self::otpDebugAutofill();
        } else {
            $result['autofill'] = false;
        }
        return $result;
    }

    public static function verifyOtp(string $rawPhone, string $purpose, string $code, string $ipHash): array
    {
        if (!in_array($purpose, ['register', 'reset'], true)) {
            throw ApiException::validation(['purpose' => ['Purpose must be register or reset.']]);
        }
        $phone = self::normalizePhone($rawPhone);
        $code = trim($code);
        if (!preg_match('/^\d{6}$/', $code)) {
            throw ApiException::validation(['code' => ['Enter the 6-digit verification code.']]);
        }
        $row = Database::fetch('SELECT * FROM phone_verifications WHERE phone = ? AND purpose = ? ORDER BY id DESC LIMIT 1', [$phone, $purpose]);
        if (!$row || $row['consumed_at'] !== null || strtotime((string) $row['expires_at'] . ' UTC') <= time()) {
            throw new ApiException(422, 'invalid_code', 'The verification code is invalid or has expired. Request a new code.');
        }
        if ((int) $row['attempts'] >= (int) $row['max_attempts']) {
            throw new ApiException(429, 'too_many_attempts', 'Too many incorrect attempts. Request a new verification code.');
        }
        if (!hash_equals((string) $row['code_hash'], self::otpHash($phone, $purpose, $code))) {
            $attempts = (int) $row['attempts'] + 1;
            Database::execute('UPDATE phone_verifications SET attempts = ? WHERE id = ?', [$attempts, $row['id']]);
            $remaining = max(0, (int) $row['max_attempts'] - $attempts);
            throw new ApiException(422, 'invalid_code', 'The verification code is incorrect.', ['attempts_remaining' => $remaining]);
        }
        $token = Crypto::randomToken(32);
        Database::execute(
            'UPDATE phone_verifications SET consumed_at = UTC_TIMESTAMP(), verified_at = UTC_TIMESTAMP(), onscreen_code = NULL, verification_token_hash = ?, token_expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE) WHERE id = ?',
            [hash('sha256', $token), self::VERIFICATION_TOKEN_TTL_MINUTES, $row['id']]
        );
        AuditService::log('user', null, 'otp.verified', 'phone_verification', (string) $row['id'], ['purpose' => $purpose, 'phone_masked' => self::maskPhone($phone)], $ipHash);
        return ['verified' => true, 'phone' => $phone, 'purpose' => $purpose, 'verification_token' => $token, 'expires_in' => self::VERIFICATION_TOKEN_TTL_MINUTES * 60];
    }

    private static function consumeVerificationToken(string $phone, string $purpose, string $token): ?array
    {
        if ($token === '') {
            return null;
        }
        $row = Database::fetch(
            'SELECT * FROM phone_verifications WHERE phone = ? AND purpose = ? AND verification_token_hash = ? AND verified_at IS NOT NULL AND token_expires_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1',
            [$phone, $purpose, hash('sha256', $token)]
        );
        return $row ?: null;
    }

    public static function register(array $data, string $ipHash, string $userAgent): array
    {
        if (Settings::get('identity.allow_registration', true) !== true) {
            throw ApiException::forbidden('New ARION account registration is currently disabled.', 'registration_disabled');
        }
        $phone = self::normalizePhone($data['phone'] ?? null);
        $token = is_string($data['verification_token'] ?? null) ? trim($data['verification_token']) : '';
        $verification = self::consumeVerificationToken($phone, 'register', $token);
        if ($verification === null) {
            throw new ApiException(422, 'verification_required', 'Phone verification is required or has expired. Please verify your phone again.');
        }
        $pre = [];
        foreach (['first_name' => 'First name is required.', 'last_name' => 'Last name is required.', 'username' => 'Username is required.', 'password' => 'Password is required.'] as $field => $msg) {
            if (!is_string($data[$field] ?? null) || trim((string) $data[$field]) === '') {
                $pre[$field][] = $msg;
            }
        }
        $genderInput = $data['gender'] ?? null;
        if (!is_string($genderInput) || trim($genderInput) === '') {
            $pre['gender'][] = 'Gender is required. Please choose female or male.';
        } elseif (!in_array(trim($genderInput), self::GENDERS, true)) {
            $pre['gender'][] = 'Gender must be female or male.';
        }
        if (!isset($pre['username']) && !preg_match('/^[a-z][a-z0-9_]{2,29}$/', trim((string) $data['username']))) {
            $pre['username'][] = 'Username must start with a letter and contain only lowercase letters, numbers and underscores (3-30 characters).';
        }
        if ($pre !== []) {
            throw ApiException::validation($pre);
        }
        $v = Validator::validate($data, [
            'first_name' => 'required|string|min:1|max:80',
            'last_name' => 'required|string|min:1|max:80',
            'username' => 'required|string|min:3|max:30|regex:/^[a-z][a-z0-9_]{2,29}$/',
            'password' => 'required|string|min:8|max:200',
            'city' => 'nullable|string|max:100',
            'gender' => 'required|string|in:' . implode(',', self::GENDERS),
            'avatar' => 'nullable|string',
            'privacy' => 'nullable|array',
        ]);
        self::validatePasswordPolicy($v['password']);
        $username = strtolower($v['username']);
        if (in_array($username, self::RESERVED_USERNAMES, true)) {
            throw ApiException::validation(['username' => ['This username is reserved.']]);
        }
        if (Database::fetch('SELECT id FROM arion_users WHERE username = ?', [$username])) {
            throw ApiException::validation(['username' => ['This username is already taken.']]);
        }
        if (self::findByPhone($phone)) {
            throw ApiException::conflict('An ARION account with this phone number already exists.', 'account_exists');
        }
        $privacy = array_merge(['leaderboard_opt_in' => false, 'public_profile' => true], is_array($v['privacy'] ?? null) ? array_intersect_key($v['privacy'], ['leaderboard_opt_in' => 1, 'public_profile' => 1]) : []);
        $privacy['leaderboard_opt_in'] = (bool) ($privacy['leaderboard_opt_in'] ?? false);
        $privacy['public_profile'] = (bool) ($privacy['public_profile'] ?? true);
        $publicId = 'usr_' . bin2hex(random_bytes(8));
        $avatarPath = null;
        if (!empty($v['avatar'])) {
            $avatarPath = AppService::saveImageFromDataUrl($v['avatar'], 'avatars', $publicId);
        }
        $displayName = trim($v['first_name'] . ' ' . $v['last_name']);
        $userId = Database::transaction(function () use ($phone, $v, $username, $privacy, $publicId, $avatarPath, $displayName, $verification, $ipHash): int {
            $userId = Database::insert(
                'INSERT INTO arion_users (public_id, phone, phone_verified_at, username, first_name, last_name, display_name, avatar_path, city, gender, password_hash, status, privacy, created_at, updated_at)
                 VALUES (?, ?, UTC_TIMESTAMP(), ?, ?, ?, ?, ?, ?, ?, ?, "active", ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
                [
                    $publicId, $phone, $username, $v['first_name'], $v['last_name'], $displayName, $avatarPath,
                    isset($v['city']) ? $v['city'] : null, $v['gender'],
                    password_hash($v['password'], PASSWORD_ARGON2ID), json_encode($privacy, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ]
            );
            Database::execute('UPDATE phone_verifications SET verification_token_hash = NULL WHERE id = ?', [$verification['id']]);
            AuditService::log('user', (string) $userId, 'user.registered', 'arion_user', $publicId, ['username' => $username], $ipHash);
            return $userId;
        });
        $user = self::requireById($userId);
        $session = self::createSession($userId, $ipHash, $userAgent);
        NotificationService::create('new_user', 'success', 'New ARION account', "A new ARION account was created (@{$username}).", '/owner/identities/', 'on_new_user');
        return ['user' => self::serialize($user, true), 'session' => $session, 'csrf_token' => $session['csrf_token']];
    }

    public static function login(string $rawPhone, string $password, string $ipHash, string $userAgent): array
    {
        $phone = self::normalizePhone($rawPhone);
        $maxAttempts = max(3, (int) Settings::get('security.login_max_attempts', 5));
        $window = max(1, min(1440, (int) Settings::get('security.login_window_minutes', 15)));
        $key = 'user:' . $phone;
        $failed = (int) Database::value(
            "SELECT COUNT(*) FROM login_attempts WHERE email = ? AND ip_hash = ? AND success = 0 AND attempted_at > (UTC_TIMESTAMP() - INTERVAL {$window} MINUTE)",
            [$key, $ipHash]
        );
        if ($failed >= $maxAttempts) {
            throw new ApiException(429, 'too_many_attempts', 'Too many failed login attempts. Please try again later.', ['retry_after_minutes' => $window], ['Retry-After' => (string) ($window * 60)]);
        }
        $user = self::findByPhone($phone);
        $valid = $user !== null && password_verify($password, (string) $user['password_hash']);
        if (!$valid) {
            Database::execute('INSERT INTO login_attempts (email, ip_hash, success, attempted_at) VALUES (?, ?, 0, UTC_TIMESTAMP())', [$key, $ipHash]);
            AuditService::log('user', $user ? (string) $user['id'] : null, 'auth.user_login_failed', 'arion_user', $user['public_id'] ?? null, [], $ipHash);
            throw ApiException::unauthorized('Invalid phone number or password.', 'invalid_credentials');
        }
        if ($user['status'] === 'suspended') {
            throw self::banException($user, self::banToken($user));
        }
        if ($user['status'] !== 'active') {
            throw new ApiException(403, 'account_inactive', 'This ARION account is not active. Please contact support.');
        }
        if (password_needs_rehash((string) $user['password_hash'], PASSWORD_ARGON2ID)) {
            Database::execute('UPDATE arion_users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_ARGON2ID), $user['id']]);
        }
        Database::execute('INSERT INTO login_attempts (email, ip_hash, success, attempted_at) VALUES (?, ?, 1, UTC_TIMESTAMP())', [$key, $ipHash]);
        Database::execute('UPDATE arion_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [$user['id']]);
        $session = self::createSession((int) $user['id'], $ipHash, $userAgent);
        AuditService::log('user', (string) $user['id'], 'auth.user_login', 'arion_user', $user['public_id'], [], $ipHash);
        $user = self::requireById((int) $user['id']);
        return ['user' => self::serialize($user, true), 'session' => $session, 'csrf_token' => $session['csrf_token']];
    }

    public static function resetPassword(array $data, string $ipHash): void
    {
        if (self::otpDeliveryMode() === 'onscreen') {
            throw ApiException::forbidden('Password recovery is temporarily disabled while on-screen verification is active.', 'password_reset_disabled');
        }
        $phone = self::normalizePhone($data['phone'] ?? null);
        $token = is_string($data['verification_token'] ?? null) ? trim($data['verification_token']) : '';
        $verification = self::consumeVerificationToken($phone, 'reset', $token);
        if ($verification === null) {
            throw new ApiException(422, 'verification_required', 'Phone verification is required or has expired.');
        }
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';
        self::validatePasswordPolicy($password);
        $user = self::findByPhone($phone);
        if (!$user) {
            throw ApiException::notFound('ARION account not found.', 'user_not_found');
        }
        if ($user['status'] === 'suspended') {
            throw self::banException($user, self::banToken($user));
        }
        if ($user['status'] !== 'active') {
            throw new ApiException(403, 'account_inactive', 'This ARION account is not active. Please contact support.');
        }
        Database::execute('UPDATE arion_users SET password_hash = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [password_hash($password, PASSWORD_ARGON2ID), $user['id']]);
        Database::execute('UPDATE phone_verifications SET verification_token_hash = NULL WHERE id = ?', [$verification['id']]);
        self::revokeAllSessions((int) $user['id']);
        OAuthService::revokeAllForUser((int) $user['id']);
        AuditService::log('user', (string) $user['id'], 'auth.user_password_reset', 'arion_user', $user['public_id'], [], $ipHash);
    }

    public static function changePassword(int $userId, int $currentSessionId, string $current, string $new, string $ipHash): void
    {
        $user = self::requireById($userId);
        if (!password_verify($current, (string) $user['password_hash'])) {
            throw ApiException::validation(['current_password' => ['Current password is incorrect.']]);
        }
        if (password_verify($new, (string) $user['password_hash'])) {
            throw ApiException::validation(['new_password' => ['New password must differ from the current password.']]);
        }
        self::validatePasswordPolicy($new);
        Database::execute('UPDATE arion_users SET password_hash = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [password_hash($new, PASSWORD_ARGON2ID), $userId]);
        self::revokeAllSessions($userId, $currentSessionId);
        AuditService::log('user', (string) $userId, 'auth.user_password_changed', 'arion_user', $user['public_id'], [], $ipHash);
    }

    // ───────────────────────────── Profile & privacy ─────────────────────────────

    public static function updateProfile(array $user, array $data, string $ipHash): array
    {
        $updates = [];
        if (array_key_exists('first_name', $data)) {
            $v = Validator::validate(['first_name' => $data['first_name']], ['first_name' => 'required|string|min:1|max:80']);
            $updates['first_name'] = $v['first_name'];
        }
        if (array_key_exists('last_name', $data)) {
            $v = Validator::validate(['last_name' => $data['last_name']], ['last_name' => 'required|string|min:1|max:80']);
            $updates['last_name'] = $v['last_name'];
        }
        if (array_key_exists('username', $data)) {
            $v = Validator::validate(['username' => $data['username']], ['username' => 'required|string|min:3|max:30|regex:/^[a-z][a-z0-9_]{2,29}$/']);
            $username = strtolower($v['username']);
            if (in_array($username, self::RESERVED_USERNAMES, true)) {
                throw ApiException::validation(['username' => ['This username is reserved.']]);
            }
            $taken = Database::fetch('SELECT id FROM arion_users WHERE username = ? AND id <> ?', [$username, $user['id']]);
            if ($taken) {
                throw ApiException::conflict('This username is already taken.', 'username_taken');
            }
            $updates['username'] = $username;
        }
        if (array_key_exists('city', $data)) {
            $city = $data['city'];
            if ($city !== null && (!is_string($city) || mb_strlen(trim($city)) > 100)) {
                throw ApiException::validation(['city' => ['City must be at most 100 characters.']]);
            }
            $updates['city'] = $city === null || trim((string) $city) === '' ? null : trim((string) $city);
        }
        if (array_key_exists('gender', $data)) {
            $gender = is_string($data['gender']) ? trim($data['gender']) : '';
            if (!in_array($gender, self::GENDERS, true)) {
                throw ApiException::validation(['gender' => ['Gender must be female or male.']]);
            }
            $updates['gender'] = $gender;
        }
        $oldAvatar = $user['avatar_path'] ?? null;
        $newAvatar = null;
        if (isset($data['avatar']) && is_string($data['avatar']) && $data['avatar'] !== '') {
            $newAvatar = AppService::saveImageFromDataUrl($data['avatar'], 'avatars', $user['public_id']);
            $updates['avatar_path'] = $newAvatar;
        }
        if (isset($updates['first_name']) || isset($updates['last_name'])) {
            $first = $updates['first_name'] ?? $user['first_name'];
            $last = $updates['last_name'] ?? $user['last_name'];
            $updates['display_name'] = trim($first . ' ' . $last);
        }
        if ($updates === []) {
            return self::serialize($user, true);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $user['id'];
        Database::execute("UPDATE arion_users SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        if ($newAvatar !== null && $oldAvatar && $oldAvatar !== $newAvatar) {
            AppService::deleteStoredFile((string) $oldAvatar);
        }
        AuditService::log('user', (string) $user['id'], 'user.profile_updated', 'arion_user', $user['public_id'], ['fields' => array_keys($updates)], $ipHash);
        return self::serialize(self::requireById((int) $user['id']), true);
    }

    public static function updatePrivacy(array $user, array $data, string $ipHash): array
    {
        $privacy = self::privacy($user);
        foreach (['leaderboard_opt_in', 'public_profile'] as $key) {
            if (array_key_exists($key, $data)) {
                if (!is_bool($data[$key])) {
                    throw ApiException::validation([$key => ['Must be a boolean.']]);
                }
                $privacy[$key] = $data[$key];
            }
        }
        Database::execute('UPDATE arion_users SET privacy = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [json_encode($privacy, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $user['id']]);
        AuditService::log('user', (string) $user['id'], 'user.privacy_updated', 'arion_user', $user['public_id'], $privacy, $ipHash);
        return self::privacy(self::requireById((int) $user['id']));
    }

    public static function requestDeletion(int $userId, string $password, string $ipHash): array
    {
        $user = self::requireById($userId);
        if (!password_verify($password, (string) $user['password_hash'])) {
            throw ApiException::validation(['password' => ['Password is incorrect.']]);
        }
        $grace = max(1, min(90, (int) Settings::get('identity.deletion_grace_days', 14)));
        Database::execute('UPDATE arion_users SET status = "deletion_requested", deletion_requested_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?', [$userId]);
        self::revokeAllSessions($userId);
        OAuthService::revokeAllForUser($userId);
        Database::execute('UPDATE user_app_connections SET status = "disconnected", disconnected_at = UTC_TIMESTAMP() WHERE user_id = ? AND status = "connected"', [$userId]);
        Database::execute('UPDATE user_consents SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [$userId]);
        AuditService::log('user', (string) $userId, 'user.deletion_requested', 'arion_user', $user['public_id'], ['grace_days' => $grace], $ipHash);
        return ['requested' => true, 'grace_days' => $grace];
    }

    /** Physically delete an account and its files (cascades DB rows). Used by owner delete endpoint and retention job. */
    public static function purgeUser(int $userId, ?int $actorOwnerId = null): bool
    {
        $user = self::findById($userId);
        if (!$user) {
            return false;
        }
        $attachments = Database::fetchAll(
            'SELECT sa.path FROM support_attachments sa JOIN support_tickets st ON st.id = sa.ticket_id WHERE st.user_id = ?',
            [$userId]
        );
        foreach ($attachments as $a) {
            SupportService::deleteStoredAttachment((string) $a['path']);
        }
        if (!empty($user['avatar_path'])) {
            AppService::deleteStoredFile((string) $user['avatar_path']);
        }
        Database::execute('DELETE FROM arion_users WHERE id = ?', [$userId]);
        AuditService::log($actorOwnerId !== null ? 'owner' : 'system', $actorOwnerId !== null ? (string) $actorOwnerId : null, 'user.purged', 'arion_user', $user['public_id'], ['username' => $user['username']]);
        return true;
    }

    public static function purgeExpiredDeletions(): int
    {
        $grace = max(1, (int) Settings::get('identity.deletion_grace_days', 14));
        $rows = Database::fetchAll(
            'SELECT id FROM arion_users WHERE status = "deletion_requested" AND deletion_requested_at IS NOT NULL AND deletion_requested_at < (UTC_TIMESTAMP() - INTERVAL ' . $grace . ' DAY)'
        );
        $count = 0;
        foreach ($rows as $row) {
            if (self::purgeUser((int) $row['id'])) {
                $count++;
            }
        }
        return $count;
    }

    // ───────────────────────────── Owner admin ─────────────────────────────

    /** Aggregate identity metrics used by the owner overview and identity dashboard. */
    public static function overviewStats(): array
    {
        $stats = [
            'total_accounts' => (int) Database::value('SELECT COUNT(*) FROM arion_users'),
            'active_accounts' => (int) Database::value("SELECT COUNT(*) FROM arion_users WHERE status = 'active'"),
            'admin_accounts' => (int) Database::value("SELECT COUNT(*) FROM arion_users WHERE role = 'admin'"),
            'new_today' => (int) Database::value('SELECT COUNT(*) FROM arion_users WHERE created_at >= UTC_DATE()'),
            'new_7d' => (int) Database::value('SELECT COUNT(*) FROM arion_users WHERE created_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)'),
            'active_today' => (int) Database::value('SELECT COUNT(DISTINCT i.arion_user_id) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id IS NOT NULL AND e.occurred_at >= UTC_DATE()'),
            'mau' => (int) Database::value('SELECT COUNT(DISTINCT i.arion_user_id) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id IS NOT NULL AND e.occurred_at >= (UTC_TIMESTAMP() - INTERVAL 30 DAY)'),
            'ecosystem_active_7d' => (int) Database::value('SELECT COUNT(DISTINCT i.arion_user_id) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id IS NOT NULL AND e.occurred_at >= (UTC_TIMESTAMP() - INTERVAL 7 DAY)'),
            'linked_installations' => (int) Database::value('SELECT COUNT(*) FROM installations WHERE arion_user_id IS NOT NULL'),
            'total_installations' => (int) Database::value('SELECT COUNT(*) FROM installations'),
            'connected_apps' => (int) Database::value("SELECT COUNT(*) FROM user_app_connections WHERE status = 'connected'"),
            'active_consents' => (int) Database::value('SELECT COUNT(*) FROM user_consents WHERE revoked_at IS NULL'),
            'oauth_clients' => (int) Database::value('SELECT COUNT(*) FROM oauth_clients'),
            'active_access_tokens' => (int) Database::value('SELECT COUNT(*) FROM oauth_access_tokens WHERE revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()'),
            'achievements_unlocked' => (int) Database::value('SELECT COUNT(*) FROM user_achievements'),
            'points_awarded' => (int) (Database::value('SELECT COALESCE(SUM(points), 0) FROM points_ledger WHERE points > 0') ?? 0),
            'open_tickets' => (int) Database::value("SELECT COUNT(*) FROM support_tickets WHERE status IN ('open','answered','pending')"),
        ];
        $rows = Database::fetchAll(
            "SELECT DATE(e.occurred_at) d, COUNT(DISTINCT i.arion_user_id) c FROM events e JOIN installations i ON i.id = e.installation_id
             WHERE i.arion_user_id IS NOT NULL AND e.occurred_at >= (UTC_DATE() - INTERVAL 6 DAY) GROUP BY DATE(e.occurred_at)"
        );
        $byDate = array_column($rows, 'c', 'd');
        $series = [];
        $sum = 0;
        for ($i = 6; $i >= 0; $i--) {
            $date = gmdate('Y-m-d', time() - $i * 86400);
            $c = (int) ($byDate[$date] ?? 0);
            $series[] = ['date' => $date, 'active_users' => $c];
            $sum += $c;
        }
        $stats['dau_avg_7d'] = round($sum / 7, 1);
        return ['stats' => $stats, 'series' => $series];
    }

    /** Active on-screen verification codes (only populated while on-screen OTP mode is active). */
    public static function otpPreview(): array
    {
        $rows = Database::fetchAll(
            'SELECT id, phone, purpose, onscreen_code AS code, attempts, max_attempts, expires_at, created_at
             FROM phone_verifications
             WHERE onscreen_code IS NOT NULL AND consumed_at IS NULL AND expires_at > UTC_TIMESTAMP()
             ORDER BY id DESC LIMIT 50'
        );
        return array_map(fn (array $r) => [
            'id' => (int) $r['id'],
            'phone' => $r['phone'],
            'purpose' => $r['purpose'],
            'code' => $r['code'],
            'attempts' => (int) $r['attempts'],
            'max_attempts' => (int) $r['max_attempts'],
            'expires_at' => $r['expires_at'],
            'created_at' => $r['created_at'],
        ], $rows);
    }

    public static function adminList(array $filters): array
    {
        $where = ['1 = 1'];
        $params = [];
        if (!empty($filters['search'])) {
            $like = '%' . AppService::escapeLike(trim((string) $filters['search'])) . '%';
            $where[] = '(u.public_id LIKE ? OR u.phone LIKE ? OR u.username LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ? OR u.display_name LIKE ?)';
            array_push($params, $like, $like, $like, $like, $like, $like);
        }
        if (!empty($filters['status'])) {
            $where[] = 'u.status = ?';
            $params[] = $filters['status'];
        }
        if (!empty($filters['role'])) {
            if (!in_array($filters['role'], self::ROLES, true)) {
                throw ApiException::validation(['role' => ['Role must be user or admin.']]);
            }
            $where[] = 'u.role = ?';
            $params[] = $filters['role'];
        }
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) FROM arion_users u WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT u.*,
                (SELECT COUNT(*) FROM user_app_connections c WHERE c.user_id = u.id AND c.status = 'connected') AS connected_apps,
                (SELECT COUNT(*) FROM user_achievements ua WHERE ua.user_id = u.id) AS achievements_count,
                (SELECT COUNT(*) FROM oauth_access_tokens t WHERE t.user_id = u.id AND t.revoked_at IS NULL AND t.expires_at > UTC_TIMESTAMP()) AS active_tokens
             FROM arion_users u WHERE {$whereSql} ORDER BY u.created_at DESC, u.id DESC LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        $items = array_map(fn (array $u) => array_merge(self::serialize($u, false, true), [
            'connected_apps' => (int) $u['connected_apps'],
            'achievements_count' => (int) $u['achievements_count'],
            'active_tokens' => (int) $u['active_tokens'],
        ]), $rows);
        return ['items' => $items, 'total' => $total, 'page' => $page, 'per_page' => $perPage];
    }

    public static function adminDetail(array $user): array
    {
        $id = (int) $user['id'];
        $serialized = self::serialize($user, false, true);
        $data = $serialized;
        $data['user'] = $serialized;
        $data['last_login_at'] = $user['last_login_at'];
        $data['stats'] = [
            'connected_apps' => (int) Database::value("SELECT COUNT(*) FROM user_app_connections WHERE user_id = ? AND status = 'connected'", [$id]),
            'sessions' => (int) Database::value('SELECT COUNT(*) FROM arion_user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP()', [$id]),
            'achievements' => (int) Database::value('SELECT COUNT(*) FROM user_achievements WHERE user_id = ?', [$id]),
            'points_lifetime' => (int) (Database::value('SELECT COALESCE(SUM(points), 0) FROM points_ledger WHERE user_id = ?', [$id]) ?? 0),
            'support_tickets' => (int) Database::value('SELECT COUNT(*) FROM support_tickets WHERE user_id = ?', [$id]),
            'event_count' => (int) Database::value('SELECT COUNT(*) FROM events e JOIN installations i ON i.id = e.installation_id WHERE i.arion_user_id = ?', [$id]),
            'records' => (int) Database::value('SELECT COUNT(*) FROM dynamic_records r JOIN installations i ON i.id = r.installation_id WHERE i.arion_user_id = ?', [$id]),
        ];
        $data['recent_records'] = RecordService::userRecords($user, ['page' => 1, 'per_page' => 10])['items'];
        $sessions = Database::fetchAll('SELECT id, user_agent, ip_hash, created_at, last_seen_at, expires_at FROM arion_user_sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP() ORDER BY last_seen_at DESC LIMIT 50', [$id]);
        $data['sessions'] = array_map(fn (array $s) => [
            'id' => (int) $s['id'],
            'user_agent' => $s['user_agent'],
            'device' => self::describeAgent((string) $s['user_agent']),
            'created_at' => $s['created_at'],
            'last_seen_at' => $s['last_seen_at'],
            'expires_at' => $s['expires_at'],
        ], $sessions);
        $connections = Database::fetchAll(
            'SELECT c.*, a.app_id, a.name AS app_name, a.icon_path, oc.client_id
             FROM user_app_connections c JOIN applications a ON a.id = c.application_id JOIN oauth_clients oc ON oc.id = c.client_db_id
             WHERE c.user_id = ? ORDER BY c.last_connected_at DESC',
            [$id]
        );
        $data['connections'] = array_map(fn (array $c) => [
            'app_id' => $c['app_id'],
            'app_name' => $c['app_name'],
            'icon_url' => AppService::iconUrl($c),
            'client_id' => $c['client_id'],
            'status' => $c['status'],
            'scopes' => $c['scopes'] !== null ? json_decode((string) $c['scopes'], true) : [],
            'first_connected_at' => $c['first_connected_at'],
            'last_connected_at' => $c['last_connected_at'],
            'disconnected_at' => $c['disconnected_at'],
        ], $connections);
        $consents = Database::fetchAll(
            'SELECT uc.*, a.app_id, a.name AS app_name, oc.client_id FROM user_consents uc JOIN applications a ON a.id = uc.application_id JOIN oauth_clients oc ON oc.id = uc.client_db_id WHERE uc.user_id = ? ORDER BY uc.updated_at DESC',
            [$id]
        );
        $data['consents'] = array_map(fn (array $c) => [
            'id' => (int) $c['id'],
            'app_id' => $c['app_id'],
            'app_name' => $c['app_name'],
            'client_id' => $c['client_id'],
            'scopes' => json_decode((string) $c['scopes'], true) ?? [],
            'granted_at' => $c['granted_at'],
            'updated_at' => $c['updated_at'],
            'revoked_at' => $c['revoked_at'],
        ], $consents);
        $ach = Database::fetchAll('SELECT ua.unlocked_at, ac.id, ac.name, ac.icon, ac.points, a.name AS app_name FROM user_achievements ua JOIN achievements ac ON ac.id = ua.achievement_id LEFT JOIN applications a ON a.id = ua.application_id WHERE ua.user_id = ? ORDER BY ua.unlocked_at DESC LIMIT 50', [$id]);
        $data['achievements'] = array_map(fn (array $a) => ['id' => (int) $a['id'], 'name' => $a['name'], 'icon' => $a['icon'], 'points' => (int) $a['points'], 'app_name' => $a['app_name'], 'unlocked_at' => $a['unlocked_at']], $ach);
        $points = Database::fetchAll('SELECT p.points, p.reason, p.source_type, p.created_at, a.name AS app_name FROM points_ledger p LEFT JOIN applications a ON a.id = p.application_id WHERE p.user_id = ? ORDER BY p.id DESC LIMIT 25', [$id]);
        $data['points_history'] = array_map(fn (array $p) => ['points' => (int) $p['points'], 'reason' => $p['reason'], 'source_type' => $p['source_type'], 'app_name' => $p['app_name'], 'created_at' => $p['created_at']], $points);
        $tickets = Database::fetchAll('SELECT id, ticket_no, subject, status, priority, updated_at FROM support_tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10', [$id]);
        $data['tickets'] = array_map(fn (array $t) => ['id' => (int) $t['id'], 'ticket_no' => $t['ticket_no'], 'subject' => $t['subject'], 'status' => $t['status'], 'priority' => $t['priority'], 'updated_at' => $t['updated_at']], $tickets);
        return $data;
    }

    /**
     * Activate or ban an account. A ban stores a reason and optional expiry (ban_days / ban_until),
     * revokes sessions, tokens, connections and linked installations so covered apps stop working.
     */
    public static function setStatus(array $user, string $status, int $ownerId, string $ipHash, array $ban = []): array
    {
        if (!in_array($status, ['active', 'suspended'], true)) {
            throw ApiException::validation(['status' => ['Status must be active or suspended.']]);
        }
        if ($status === 'suspended') {
            $reason = isset($ban['ban_reason']) && is_string($ban['ban_reason']) ? trim($ban['ban_reason']) : '';
            if ($reason === '') {
                $reason = 'Account suspended by ARION administration.';
            }
            if (mb_strlen($reason) > 500) {
                throw ApiException::validation(['ban_reason' => ['Ban reason must be at most 500 characters.']]);
            }
            $until = null;
            $daysRaw = $ban['ban_days'] ?? null;
            if ($daysRaw !== null && $daysRaw !== '' && $daysRaw !== 0 && $daysRaw !== '0') {
                $days = filter_var($daysRaw, FILTER_VALIDATE_INT);
                if ($days === false || $days < 1 || $days > 3650) {
                    throw ApiException::validation(['ban_days' => ['Temporary ban length must be between 1 and 3650 days.']]);
                }
                $until = gmdate('Y-m-d H:i:s', time() + $days * 86400);
            } elseif (!empty($ban['ban_until']) && is_string($ban['ban_until'])) {
                try {
                    $dt = new \DateTimeImmutable($ban['ban_until'], new \DateTimeZone('UTC'));
                } catch (\Throwable) {
                    throw ApiException::validation(['ban_until' => ['ban_until must be a valid date and time.']]);
                }
                if ($dt->getTimestamp() <= time()) {
                    throw ApiException::validation(['ban_until' => ['Ban expiry must be in the future.']]);
                }
                $until = $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
            }
            Database::execute(
                'UPDATE arion_users SET status = ?, ban_reason = ?, ban_until = ?, banned_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$status, $reason, $until, $user['id']]
            );
            $userId = (int) $user['id'];
            self::revokeAllSessions($userId);
            OAuthService::revokeAllForUser($userId);
            Database::execute('UPDATE installations SET arion_user_id = NULL, updated_at = UTC_TIMESTAMP() WHERE arion_user_id = ?', [$userId]);
            Database::execute(
                'UPDATE user_app_connections SET status = "disconnected", disconnected_at = UTC_TIMESTAMP(), installation_id = NULL WHERE user_id = ? AND status = "connected"',
                [$userId]
            );
            Database::execute('UPDATE user_consents SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL', [$userId]);
            AuditService::owner($ownerId, 'user.banned', 'arion_user', $user['public_id'], [
                'username' => $user['username'],
                'ban_reason' => $reason,
                'ban_until' => $until,
                'permanent' => $until === null,
            ], $ipHash);
        } else {
            Database::execute(
                'UPDATE arion_users SET status = "active", ban_reason = NULL, ban_until = NULL, banned_at = NULL, updated_at = UTC_TIMESTAMP() WHERE id = ?',
                [$user['id']]
            );
            AuditService::owner($ownerId, 'user.activated', 'arion_user', $user['public_id'], ['username' => $user['username']], $ipHash);
        }
        return self::serialize(self::requireById((int) $user['id']), false, true);
    }

    public static function setRole(array $user, string $role, int $ownerId, string $ipHash): array
    {
        if (!in_array($role, self::ROLES, true)) {
            throw ApiException::validation(['role' => ['Role must be user or admin.']]);
        }
        Database::execute('UPDATE arion_users SET role = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$role, $user['id']]);
        AuditService::owner($ownerId, 'user.role_changed', 'arion_user', $user['public_id'], ['username' => $user['username'], 'role' => $role], $ipHash);
        return self::serialize(self::requireById((int) $user['id']), false, true);
    }
}
