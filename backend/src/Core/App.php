<?php

declare(strict_types=1);

namespace Arion\Core;

use Arion\Services\Crypto;

final class App
{
    public function __construct(private readonly Router $router)
    {
    }

    public static function build(): self
    {
        $router = new Router();
        $routes = require dirname(__DIR__, 2) . '/routes/api.php';
        $routes($router);
        return new self($router);
    }

    public function router(): Router
    {
        return $this->router;
    }

    public function handle(Request $request): Response
    {
        $started = microtime(true);
        $errorCode = null;
        $response = null;

        try {
            $maxKb = max(64, Env::int('ARION_MAX_BODY_KB', 2048));
            $contentLength = (int) $request->header('content-length', '0');
            if ($contentLength > $maxKb * 1024) {
                throw ApiException::payloadTooLarge($maxKb);
            }
            if ($request->method === 'OPTIONS') {
                $response = Response::noContent();
            } else {
                $response = $this->router->dispatch($request);
            }
        } catch (ApiException $e) {
            $errorCode = $e->errorCode;
            $response = Response::error($e->status, $e->errorCode, $e->getMessage(), $e->details, $e->headers);
        } catch (\Throwable $e) {
            $errorCode = 'server_error';
            error_log('[arion] ' . $request->requestId . ' ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
            $response = Response::error(500, 'server_error', 'An unexpected server error occurred. Reference: ' . $request->requestId);
        }

        $this->applyCors($request, $response);
        if ($request->rateLimit !== null && !isset($response->headers['X-RateLimit-Limit'])) {
            $response->headers['X-RateLimit-Limit'] = (string) $request->rateLimit['limit'];
            $response->headers['X-RateLimit-Remaining'] = (string) $request->rateLimit['remaining'];
        }
        $this->logRequest($request, $response, $started, $errorCode);
        return $response;
    }

    private function applyCors(Request $request, Response $response): void
    {
        $origin = $request->header('origin');
        if ($origin === null || $origin === '') {
            return;
        }
        $allowed = array_filter(array_map('trim', explode(',', (string) Env::get('ARION_CORS_ORIGIN', ''))));
        if (!in_array($origin, $allowed, true)) {
            return;
        }
        $response->headers['Access-Control-Allow-Origin'] = $origin;
        $response->headers['Access-Control-Allow-Credentials'] = 'true';
        $response->headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
        $response->headers['Access-Control-Allow-Headers'] = 'Content-Type, X-CSRF-Token, X-ARION-Key, Authorization, X-ARION-Authorization, If-None-Match, X-ARION-SDK-Version';
        $response->headers['Access-Control-Expose-Headers'] = 'X-Request-Id, X-RateLimit-Limit, X-RateLimit-Remaining, ETag, Retry-After';
        $response->headers['Access-Control-Max-Age'] = '600';
        $response->headers['Vary'] = 'Origin';
    }

    private function logRequest(Request $request, Response $response, float $started, ?string $errorCode): void
    {
        try {
            $duration = round((microtime(true) - $started) * 1000, 2);
            Database::execute(
                'INSERT INTO api_logs (request_id, method, path, status_code, duration_ms, application_id, owner_id, ip_hash, user_agent, error_code, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
                [
                    $request->requestId,
                    $request->method,
                    substr($request->path, 0, 255),
                    $response->status,
                    $duration,
                    $request->application['id'] ?? null,
                    $request->owner['id'] ?? null,
                    $request->ipHash(),
                    $request->userAgent(),
                    $errorCode,
                ]
            );
        } catch (\Throwable $e) {
            error_log('[arion] failed to write api log: ' . $e->getMessage());
        }
    }
}
