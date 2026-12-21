<?php

declare(strict_types=1);

namespace Arion\Services;

/**
 * OAuth 2.0 / OIDC error raised by OAuthService. Controllers map it to standard OAuth error responses.
 */
final class OAuthException extends \RuntimeException
{
    public function __construct(
        public readonly string $oauthError,
        string $description,
        public readonly ?string $redirectUri = null,
        public readonly ?string $state = null,
        public readonly int $httpStatus = 400,
    ) {
        parent::__construct($description, $httpStatus);
    }
}
