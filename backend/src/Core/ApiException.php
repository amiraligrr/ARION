<?php

declare(strict_types=1);

namespace Arion\Core;

/**
 * Application-level exception that maps cleanly to a JSON API error response.
 */
class ApiException extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $details = [],
        public readonly array $headers = [],
    ) {
        parent::__construct($message, $status);
    }

    public static function badRequest(string $message = 'Bad request', string $code = 'bad_request', array $details = []): self
    {
        return new self(400, $code, $message, $details);
    }

    public static function unauthorized(string $message = 'Authentication required', string $code = 'unauthorized'): self
    {
        return new self(401, $code, $message);
    }

    public static function forbidden(string $message = 'You are not allowed to perform this action', string $code = 'forbidden'): self
    {
        return new self(403, $code, $message);
    }

    public static function notFound(string $message = 'Resource not found', string $code = 'not_found'): self
    {
        return new self(404, $code, $message);
    }

    public static function conflict(string $message, string $code = 'conflict', array $details = []): self
    {
        return new self(409, $code, $message, $details);
    }

    public static function validation(array $fields, string $message = 'The given data was invalid.'): self
    {
        return new self(422, 'validation_error', $message, ['fields' => $fields]);
    }

    public static function tooManyRequests(int $retryAfter, string $message = 'Too many requests. Please slow down.'): self
    {
        return new self(429, 'rate_limited', $message, ['retry_after' => $retryAfter], ['Retry-After' => (string) $retryAfter]);
    }

    public static function payloadTooLarge(int $maxKb): self
    {
        return new self(413, 'payload_too_large', "Request payload exceeds the {$maxKb} KB limit.");
    }

    public static function serviceUnavailable(string $message = 'Service temporarily unavailable', string $code = 'service_unavailable'): self
    {
        return new self(503, $code, $message);
    }
}
