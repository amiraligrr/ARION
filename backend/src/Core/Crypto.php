<?php

declare(strict_types=1);

namespace Arion\Core;

final class Crypto
{
    private static ?string $key = null;

    private static function key(): string
    {
        if (self::$key === null) {
            $secret = Env::get('ARION_APP_KEY');
            if ($secret === null || strlen($secret) < 16) {
                throw new \RuntimeException('ARION_APP_KEY must be set (at least 16 characters).');
            }
            // Normalise any length secret into a 32-byte key.
            self::$key = hash('sha256', $secret, true);
        }
        return self::$key;
    }

    public static function encrypt(string $plaintext): string
    {
        $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $cipher = sodium_crypto_secretbox($plaintext, $nonce, self::key());
        return 'v1:' . base64_encode($nonce . $cipher);
    }

    public static function decrypt(string $payload): string
    {
        if (!str_starts_with($payload, 'v1:')) {
            throw new \RuntimeException('Unsupported ciphertext format.');
        }
        $raw = base64_decode(substr($payload, 3), true);
        if ($raw === false || strlen($raw) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) {
            throw new \RuntimeException('Invalid ciphertext.');
        }
        $nonce = substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $cipher = substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
        $plain = sodium_crypto_secretbox_open($cipher, $nonce, self::key());
        if ($plain === false) {
            throw new \RuntimeException('Unable to decrypt stored secret.');
        }
        return $plain;
    }

    public static function hashKey(string $key): string
    {
        return hash('sha256', $key);
    }

    public static function hashIp(string $ip): string
    {
        return hash_hmac('sha256', $ip, self::key());
    }

    public static function randomToken(int $bytes = 32): string
    {
        return bin2hex(random_bytes($bytes));
    }

    public static function generateClientKey(): string
    {
        return 'arion_pk_' . bin2hex(random_bytes(18)); // 36 hex chars = 144 bits
    }

    public static function generateAppId(): string
    {
        return 'app_' . bin2hex(random_bytes(6));
    }

    public static function uuidv4(): string
    {
        $data = random_bytes(16);
        $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
        $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}
