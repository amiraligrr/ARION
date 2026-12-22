<?php

declare(strict_types=1);

namespace Arion\Core;

final class Request
{
    public readonly string $method;
    public readonly string $path;
    public readonly string $requestId;
    /** @var array<string,string> */
    private array $headers = [];
    /** @var array<string,mixed> */
    private array $query;
    /** @var array<string,string> */
    private array $cookies;
    private ?array $body = null;
    private ?string $rawBody = null;
    private string $ip;

    /** Auth context */
    public ?array $owner = null;
    public ?array $ownerSession = null;
    public ?array $application = null;
    public ?array $rateLimit = null;
    /** ARION end-user context (user session cookie and/or OAuth bearer token) */
    public ?array $user = null;
    public ?array $userSession = null;
    public ?array $oauth = null;
    public ?array $oauthClient = null;

    public function __construct()
    {
        $this->method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = parse_url($uri, PHP_URL_PATH) ?: '/';
        $path = '/' . trim($path, '/');
        $this->path = $path === '/' ? '/' : rtrim($path, '/');
        $this->query = $_GET;
        $this->cookies = $_COOKIE;
        $this->requestId = $this->generateRequestId();

        foreach ($_SERVER as $key => $value) {
            if (str_starts_with($key, 'HTTP_')) {
                $name = strtolower(str_replace('_', '-', substr($key, 5)));
                $this->headers[$name] = (string) $value;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $this->headers['content-type'] = (string) $_SERVER['CONTENT_TYPE'];
        }
        if (isset($_SERVER['CONTENT_LENGTH'])) {
            $this->headers['content-length'] = (string) $_SERVER['CONTENT_LENGTH'];
        }
        if (function_exists('getallheaders')) {
            foreach (getallheaders() as $k => $v) {
                $this->headers[strtolower((string) $k)] = (string) $v;
            }
        }
        // Shared Apache CGI/FastCGI setups may expose Authorization only via REDIRECT_* or env.
        if (!isset($this->headers['authorization'])) {
            foreach (['HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION'] as $authKey) {
                $authValue = $_SERVER[$authKey] ?? getenv($authKey);
                if (is_string($authValue) && trim($authValue) !== '') {
                    $this->headers['authorization'] = trim($authValue);
                    break;
                }
            }
        }

        $remote = (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        if (Env::bool('ARION_TRUST_PROXY', false) && isset($this->headers['x-forwarded-for'])) {
            $forwarded = explode(',', $this->headers['x-forwarded-for'])[0] ?? '';
            if (trim($forwarded) !== '') {
                $remote = trim($forwarded);
            }
        }
        $this->ip = $remote;
    }

    private function generateRequestId(): string
    {
        return 'req_' . bin2hex(random_bytes(10));
    }

    public function header(string $name, ?string $default = null): ?string
    {
        return $this->headers[strtolower($name)] ?? $default;
    }

    public function bearerToken(): ?string
    {
        // Shared hosting proxies may strip the standard Authorization header; the Android SDK
        // mirrors it in X-ARION-Authorization so bearer authentication still reaches PHP.
        $auth = $this->header('authorization') ?? $this->header('x-arion-authorization');
        if ($auth !== null && preg_match('/^Bearer\s+(.+)$/i', trim($auth), $m)) {
            return trim($m[1]);
        }
        return null;
    }

    public function cookie(string $name, ?string $default = null): ?string
    {
        $value = $this->cookies[$name] ?? null;
        return is_string($value) && $value !== '' ? $value : $default;
    }

    public function query(string $key, mixed $default = null): mixed
    {
        if (!array_key_exists($key, $this->query)) {
            return $default;
        }
        $value = $this->query[$key];
        return is_string($value) ? trim($value) : $value;
    }

    public function queryString(string $key, ?string $default = null): ?string
    {
        $value = $this->query($key, null);
        if ($value === null || $value === '') {
            return $default;
        }
        return is_string($value) ? $value : $default;
    }

    public function queryInt(string $key, int $default, ?int $min = null, ?int $max = null): int
    {
        $value = $this->query($key, null);
        if ($value === null || $value === '' || !is_numeric($value)) {
            return $default;
        }
        $int = (int) $value;
        if ($min !== null) {
            $int = max($min, $int);
        }
        if ($max !== null) {
            $int = min($max, $int);
        }
        return $int;
    }

    public function queryBool(string $key, bool $default = false): bool
    {
        $value = $this->query($key, null);
        if ($value === null || $value === '') {
            return $default;
        }
        return in_array(strtolower((string) $value), ['1', 'true', 'yes', 'on'], true);
    }

    /** @return array<string,mixed> */
    public function allQuery(): array
    {
        return $this->query;
    }

    public function rawBody(): string
    {
        if ($this->rawBody === null) {
            $raw = file_get_contents('php://input');
            $this->rawBody = $raw === false ? '' : $raw;
        }
        return $this->rawBody;
    }

    /** @return array<string,mixed> */
    public function body(): array
    {
        if ($this->body !== null) {
            return $this->body;
        }
        $contentType = strtolower($this->header('content-type', '') ?? '');
        if (str_contains($contentType, 'multipart/form-data') || str_contains($contentType, 'application/x-www-form-urlencoded')) {
            $this->body = $_POST;
            return $this->body;
        }
        $raw = trim($this->rawBody());
        if ($raw === '') {
            $this->body = [];
            return $this->body;
        }
        try {
            $decoded = json_decode($raw, true, 128, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw ApiException::badRequest('Request body is not valid JSON.', 'invalid_json');
        }
        if (!is_array($decoded)) {
            throw ApiException::badRequest('Request body must be a JSON object.', 'invalid_json');
        }
        $this->body = $decoded;
        return $this->body;
    }

    public function input(string $key, mixed $default = null): mixed
    {
        $body = $this->body();
        return $body[$key] ?? $default;
    }

    public function ip(): string
    {
        return $this->ip;
    }

    public function ipHash(): string
    {
        return Crypto::hashIp($this->ip);
    }

    public function userAgent(): string
    {
        return substr((string) $this->header('user-agent', ''), 0, 255);
    }

    public function isWrite(): bool
    {
        return in_array($this->method, ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }
}
