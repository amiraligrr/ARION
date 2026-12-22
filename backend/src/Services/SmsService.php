<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Env;

/**
 * SMS provider adapter for OTP delivery.
 *
 * Providers:
 *  - melipayamak (default / production): requires MELIPAYAMAK_API_KEY (console simple API)
 *    or MELIPAYAMAK_USERNAME + MELIPAYAMAK_PASSWORD (+ MELIPAYAMAK_FROM).
 *  - log (development/testing only): writes OTP to backend/storage/logs/sms.log.
 *    Never allowed when ARION_ENV=production. Production never simulates SMS delivery.
 */
final class SmsService
{
    public static function provider(): string
    {
        $provider = trim((string) Env::get('ARION_SMS_PROVIDER', ''));
        if ($provider === '') {
            // Accept SMS_DRIVER as an alias used by some hosting panels / deployments.
            $provider = trim((string) Env::get('SMS_DRIVER', 'melipayamak'));
        }
        $provider = strtolower($provider);
        return $provider !== '' ? $provider : 'melipayamak';
    }

    public static function isProduction(): bool
    {
        return strtolower((string) Env::get('ARION_ENV', 'production')) === 'production';
    }

    public static function isConfigured(): bool
    {
        $provider = self::provider();
        if ($provider === 'log') {
            return !self::isProduction();
        }
        if ($provider === 'melipayamak') {
            $apiKey = trim((string) Env::get('MELIPAYAMAK_API_KEY', ''));
            $user = trim((string) Env::get('MELIPAYAMAK_USERNAME', ''));
            $pass = trim((string) Env::get('MELIPAYAMAK_PASSWORD', ''));
            return $apiKey !== '' || ($user !== '' && $pass !== '');
        }
        return false;
    }

    public static function devCodeEnabled(): bool
    {
        return self::provider() === 'log' && !self::isProduction();
    }

    private static function logPath(): string
    {
        return dirname(__DIR__, 2) . '/storage/logs/sms.log';
    }

    public static function sendOtp(string $phone, string $code, int $ttlMinutes): void
    {
        if (!self::isConfigured()) {
            throw new ApiException(503, 'sms_not_configured', 'SMS delivery is not configured on this server yet. Please try again later.');
        }
        $provider = self::provider();
        if ($provider === 'log') {
            $dir = dirname(self::logPath());
            if (!is_dir($dir)) {
                @mkdir($dir, 0770, true);
            }
            @file_put_contents(
                self::logPath(),
                gmdate('c') . " OTP to {$phone} (valid {$ttlMinutes} min): {$code}\n",
                FILE_APPEND | LOCK_EX
            );
            return;
        }
        if ($provider !== 'melipayamak') {
            throw new ApiException(503, 'sms_not_configured', 'SMS provider is not supported.');
        }
        $template = (string) Env::get('MELIPAYAMAK_OTP_TEXT', 'ARION verification code: {code} (valid {minutes} minutes)');
        $text = str_replace(['{code}', '{minutes}'], [$code, (string) $ttlMinutes], $template);
        $apiKey = trim((string) Env::get('MELIPAYAMAK_API_KEY', ''));
        $to = ltrim($phone, '+'); // MeliPayamak expects 98xxxxxxxxxx
        $from = trim((string) Env::get('MELIPAYAMAK_FROM', ''));
        if ($apiKey !== '') {
            if ($from === '') {
                throw new ApiException(503, 'sms_not_configured', 'SMS sender number is not configured.');
            }
            $url = 'https://console.melipayamak.com/api/send/simple/' . rawurlencode($apiKey);
            [$status, $body] = self::httpPostJson($url, ['from' => $from, 'to' => $to, 'text' => $text]);
            if ($status < 200 || $status >= 300) {
                error_log('[arion] melipayamak simple API failed with HTTP ' . $status . ': ' . substr((string) $body, 0, 200));
                throw new ApiException(502, 'sms_send_failed', 'Unable to send the verification SMS right now. Please try again shortly.');
            }
            return;
        }
        $username = trim((string) Env::get('MELIPAYAMAK_USERNAME', ''));
        $password = trim((string) Env::get('MELIPAYAMAK_PASSWORD', ''));
        if ($from === '') {
            throw new ApiException(503, 'sms_not_configured', 'SMS sender number is not configured.');
        }
        [$status, $body] = self::httpPostJson('https://rest.payamak-panel.com/api/SendSMS/SendSMS', [
            'username' => $username,
            'password' => $password,
            'to' => $to,
            'from' => $from,
            'text' => $text,
            'isFlash' => false,
        ]);
        $decoded = json_decode((string) $body, true);
        $ok = $status >= 200 && $status < 300 && is_array($decoded) && (($decoded['RetStatus'] ?? 0) == 1 || !empty($decoded['Value']));
        if (!$ok) {
            error_log('[arion] melipayamak SendSMS failed HTTP ' . $status . ': ' . substr((string) $body, 0, 200));
            throw new ApiException(502, 'sms_send_failed', 'Unable to send the verification SMS right now. Please try again shortly.');
        }
    }

    /** @return array{0:int,1:string} */
    private static function httpPostJson(string $url, array $payload): array
    {
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $json,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json'],
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => 8,
                CURLOPT_TIMEOUT => 15,
                CURLOPT_SSL_VERIFYPEER => true,
            ]);
            $body = curl_exec($ch);
            $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $error = curl_error($ch);
            curl_close($ch);
            if ($body === false) {
                error_log('[arion] sms transport error: ' . $error);
                return [0, ''];
            }
            return [$status, (string) $body];
        }
        $context = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\nAccept: application/json\r\n",
                'content' => $json,
                'timeout' => 15,
                'ignore_errors' => true,
            ],
        ]);
        $body = @file_get_contents($url, false, $context);
        $status = 0;
        foreach ($http_response_header ?? [] as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $m)) {
                $status = (int) $m[1];
            }
        }
        return [$status, $body === false ? '' : $body];
    }
}
