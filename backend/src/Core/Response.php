<?php

declare(strict_types=1);

namespace Arion\Core;

final class Response
{
    /** @var array<string,string> */
    public array $headers = [];
    public int $status = 200;
    public string $body = '';
    public ?string $filePath = null;
    public ?string $downloadName = null;
    public bool $stream = false;
    public ?\Closure $streamWriter = null;
    public bool $sent = false;

    public static function json(mixed $payload, int $status = 200, array $headers = []): self
    {
        $response = new self();
        $response->status = $status;
        $response->headers = array_merge(['Content-Type' => 'application/json; charset=utf-8'], $headers);
        $response->body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE);
        return $response;
    }

    /** Standard success envelope: {"data": ...} with optional meta. */
    public static function data(mixed $data, ?array $meta = null, int $status = 200, array $headers = []): self
    {
        $payload = ['data' => $data];
        if ($meta !== null) {
            $payload['meta'] = $meta;
        }
        return self::json($payload, $status, $headers);
    }

    public static function paginated(array $items, int $total, int $page, int $perPage, array $extraMeta = []): self
    {
        $totalPages = $perPage > 0 ? (int) ceil($total / $perPage) : 0;
        return self::data($items, array_merge([
            'page' => $page,
            'per_page' => $perPage,
            'total' => $total,
            'total_pages' => $totalPages,
        ], $extraMeta));
    }

    public static function error(int $status, string $code, string $message, array $details = [], array $headers = []): self
    {
        return self::json([
            'error' => [
                'code' => $code,
                'message' => $message,
                'details' => (object) $details,
            ],
        ], $status, $headers);
    }

    public static function noContent(array $headers = []): self
    {
        $response = new self();
        $response->status = 204;
        $response->headers = $headers;
        $response->body = '';
        return $response;
    }

    public static function redirect(string $location, int $status = 302, array $headers = []): self
    {
        $response = new self();
        $response->status = $status;
        $escaped = htmlspecialchars($location, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $body = '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url='
            . $escaped
            . '"><title>Redirecting</title></head><body><p><a href="'
            . $escaped
            . '">Continue</a></p></body></html>';
        $response->headers = array_merge([
            'Location' => $location,
            'Cache-Control' => 'no-store',
            'Content-Type' => 'text/html; charset=utf-8',
            'Content-Length' => (string) strlen($body),
        ], $headers);
        $response->body = $body;
        return $response;
    }

    public static function text(string $text, int $status = 200, string $contentType = 'text/plain; charset=utf-8'): self
    {
        $response = new self();
        $response->status = $status;
        $response->headers = ['Content-Type' => $contentType];
        $response->body = $text;
        return $response;
    }

    public static function file(string $path, string $contentType, ?string $downloadName = null): self
    {
        $response = new self();
        $response->status = 200;
        $response->filePath = $path;
        $response->headers = [
            'Content-Type' => $contentType,
            'Content-Length' => (string) filesize($path),
            'Cache-Control' => 'private, max-age=300',
        ];
        if ($downloadName !== null) {
            $response->downloadName = $downloadName;
            $response->headers['Content-Disposition'] = 'attachment; filename="' . addslashes($downloadName) . '"';
        }
        return $response;
    }

    public static function stream(\Closure $writer, string $contentType, ?string $downloadName = null): self
    {
        $response = new self();
        $response->stream = true;
        $response->streamWriter = $writer;
        $response->headers = ['Content-Type' => $contentType];
        if ($downloadName !== null) {
            $response->headers['Content-Disposition'] = 'attachment; filename="' . addslashes($downloadName) . '"';
        }
        return $response;
    }

    public function withHeader(string $name, string $value): self
    {
        $this->headers[$name] = $value;
        return $this;
    }

    public function send(Request $request): void
    {
        if ($this->sent) {
            return;
        }
        $this->sent = true;
        http_response_code($this->status);
        $this->headers['X-Request-Id'] = $request->requestId;
        $this->headers['X-Content-Type-Options'] = 'nosniff';
        $this->headers['X-Frame-Options'] = 'DENY';
        $this->headers['Referrer-Policy'] = 'no-referrer';
        $this->headers['Cache-Control'] = $this->headers['Cache-Control'] ?? 'no-store, no-cache, must-revalidate';
        foreach ($this->headers as $name => $value) {
            header("$name: $value");
        }
        if ($this->stream && $this->streamWriter !== null) {
            ($this->streamWriter)();
            return;
        }
        if ($this->filePath !== null) {
            readfile($this->filePath);
            return;
        }
        echo $this->body;
    }
}
