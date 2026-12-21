<?php

declare(strict_types=1);

namespace Arion\Core;

use Arion\Services\AuthService;
use Arion\Services\Crypto;
use Arion\Services\AppService;

final class Middleware
{
    public static function owner(): callable
    {
        return function (Request $req, callable $next): Response {
            $auth = AuthService::authenticate($req->cookie(AuthService::SESSION_COOKIE));
            if ($auth === null) {
                throw ApiException::unauthorized('Authentication required.', 'unauthenticated');
            }
            $req->owner = $auth['owner'];
            $req->ownerSession = $auth['session'];
            if ($req->isWrite()) {
                $csrf = $req->header('x-csrf-token');
                if (!is_string($csrf) || $csrf === '' || !hash_equals((string) $auth['session']['csrf_token'], $csrf)) {
                    throw ApiException::forbidden('Invalid or missing CSRF token.', 'csrf_invalid');
                }
            }
            $limit = max(60, (int) Settings::get('api.admin_rate_limit_per_minute', 600));
            $rl = RateLimiter::hit('admin:' . $req->owner['id'] . ':' . $req->ipHash(), $limit, 60);
            if (!$rl['allowed']) {
                throw ApiException::tooManyRequests($rl['retry_after']);
            }
            $req->rateLimit = $rl;
            return $next($req);
        };
    }

    public static function client(): callable
    {
        return function (Request $req, callable $next): Response {
            $key = $req->header('x-arion-key') ?? $req->bearerToken();
            if (!is_string($key) || $key === '') {
                throw ApiException::unauthorized('Missing X-ARION-Key header.', 'missing_api_key');
            }
            $app = AppService::findByClientKey($key);
            if ($app === null) {
                throw ApiException::unauthorized('Invalid public client API key.', 'invalid_api_key');
            }
            if ($app['status'] !== 'active') {
                throw ApiException::forbidden('This application is disabled in ARION.', 'app_disabled');
            }
            // SDK payload limit (default 256 KB).
            $maxKb = max(16, (int) Settings::get('api.max_payload_kb', 256));
            $contentLength = (int) $req->header('content-length', '0');
            if ($contentLength > $maxKb * 1024) {
                throw ApiException::payloadTooLarge($maxKb);
            }
            $limit = max(10, (int) Settings::get('api.default_rate_limit_per_minute', 120));
            $rl = RateLimiter::hit('client:' . $app['id'] . ':' . $req->ipHash(), $limit, 60);
            if (!$rl['allowed']) {
                throw ApiException::tooManyRequests($rl['retry_after']);
            }
            $req->rateLimit = $rl;
            $req->application = $app;
            return $next($req);
        };
    }

    public static function loginThrottle(): callable
    {
        return function (Request $req, callable $next): Response {
            $rl = RateLimiter::hit('login:' . $req->ipHash(), 20, 60);
            if (!$rl['allowed']) {
                throw ApiException::tooManyRequests($rl['retry_after']);
            }
            $req->rateLimit = $rl;
            return $next($req);
        };
    }
}
