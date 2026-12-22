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
        $template = (string) Env::get('MELIPAYAMAK_OTP_TEXT', "ARION\nکد تایید شما: {code}\nلغو11");
        $text = str_replace(['{code}', '{minutes}'], [$code, (string) $ttlMinutes], $template);
        if (!str_contains($text, 'لغو11') && !str_contains($text, 'لغو 11')) {
            $text = rtrim($text) . "\nلغو11";
        }
        $apiKey = trim((string) Env::get('MELIPAYAMAK_API_KEY', ''));
        // MeliPayamak REST examples use the local 09… format for `to`.
        $to = preg_replace('/^\+98/', '0', $phone) ?? $phone;
        $from = trim((string) Env::get('MELIPAYAMAK_FROM', ''));
        if ($from === '') {
            throw new ApiException(503, 'sms_not_configured', 'SMS sender number is not configured.');
        }
        if ($apiKey !== '') {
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
        $auth = ['username' => $username, 'password' => $password, 'to' => $to, 'from' => $from];
        if ($username === '' || $password === '') {
            throw new ApiException(503, 'sms_not_configured', 'MeliPayamak credentials are incomplete.');
        }

        // Shared service lines require an approved pattern (BodyID). When configured, it is authoritative.
        $bodyId = trim((string) Env::get('MELIPAYAMAK_BODY_ID', ''));
        if ($bodyId !== '') {
            if (!ctype_digit($bodyId)) {
                throw new ApiException(503, 'sms_not_configured', 'MELIPAYAMAK_BODY_ID is invalid.');
            }
            $res = self::melipayamakRest('BaseServiceNumber', [
                'username' => $username,
                'password' => $password,
                'text' => $code,
                'to' => $to,
                'bodyId' => $bodyId,
            ]);
            if ($res['ok']) {
                return;
            }
            $detail = 'HTTP ' . $res['status'] . '/RetStatus ' . $res['ret'] . ($res['message'] !== '' ? ' (' . $res['message'] . ')' : '');
            error_log('[arion] melipayamak pattern send failed (BodyID ' . $bodyId . '): ' . $detail);
            throw new ApiException(502, 'sms_send_failed', 'Unable to send the verification SMS right now. Please try again shortly.');
        }

        // Fallback for accounts without a configured pattern: send the full text first so the
        // mandatory opt-out suffix (لغو11) is always present, then the dedicated OTP endpoint.
        $attempts = [
            ['SendSMS', $auth + ['text' => $text, 'isFlash' => 'false'], 'SendSMS'],
            ['SendOtp', $auth + ['code' => $code], 'SendOtp'],
        ];
        $errors = [];
        foreach ($attempts as [$method, $fields, $label]) {
            $res = self::melipayamakRest($method, $fields);
            if ($res['ok']) {
                return;
            }
            $errors[] = $label . ':HTTP ' . $res['status'] . '/RetStatus ' . $res['ret'] . ($res['message'] !== '' ? ' (' . $res['message'] . ')' : '');
        }
        error_log('[arion] melipayamak send failed: ' . implode('; ', $errors));
        throw new ApiException(502, 'sms_send_failed', 'Unable to send the verification SMS right now. Please try again shortly.');
    }

    /** @return array{ok:bool,status:int,ret:int,message:string} */
    private static function melipayamakRest(string $method, array $fields): array
    {
        [$status, $body] = self::httpPostForm('https://rest.payamak-panel.com/api/SendSMS/' . $method, $fields);
        $decoded = json_decode((string) $body, true);
        $ret = is_array($decoded) ? (int) ($decoded['RetStatus'] ?? 0) : 0;
        $message = is_array($decoded) ? (string) ($decoded['StrRetStatus'] ?? $decoded['Message'] ?? '') : '';
        $value = is_array($decoded) ? (string) ($decoded['Value'] ?? '') : '';
        // MeliPayamak success is RetStatus == 1 with a non-negative Value. Error payloads can contain a
        // non-empty negative Value (-111), so Value must never be treated as success by itself.
        $valueOk = $value === '' || !str_starts_with(trim($value), '-');
        $ok = $status >= 200 && $status < 300 && $ret === 1 && $valueOk;
        return ['ok' => $ok, 'status' => $status, 'ret' => $ret, 'message' => mb_substr($message, 0, 120)];
    }

    /** @return array{0:int,1:string} */
    private static function httpPostForm(string $url, array $payload): array
    {
        $data = http_build_query($payload, '', '&');
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $data,
                CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded; charset=UTF-8', 'Accept: application/json'],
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
                'header' => "Content-Type: application/x-www-form-urlencoded; charset=UTF-8\r\nAccept: application/json\r\n",
                'content' => $data,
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
