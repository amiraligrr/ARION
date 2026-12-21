<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\IdentityService;
use Arion\Services\OAuthException;
use Arion\Services\OAuthService;

final class OAuthController extends Controller
{
    private function oauthErrorResponse(OAuthException $e): Response
    {
        if ($e->redirectUri !== null) {
            $params = ['error' => $e->oauthError, 'error_description' => $e->getMessage()];
            if ($e->state !== null && $e->state !== '') {
                $params['state'] = $e->state;
            }
            return Response::redirect(OAuthService::buildRedirect($e->redirectUri, $params));
        }
        return Response::json(['error' => $e->oauthError, 'error_description' => $e->getMessage()], $e->httpStatus ?: 400, ['Cache-Control' => 'no-store']);
    }

    public function discovery(Request $req, array $params): Response
    {
        return Response::json(OAuthService::discovery(), 200, ['Cache-Control' => 'public, max-age=300']);
    }

    public function jwks(Request $req, array $params): Response
    {
        return Response::json(OAuthService::jwks(), 200, ['Cache-Control' => 'public, max-age=300']);
    }

    public function authorize(Request $req, array $params): Response
    {
        $raw = $req->allQuery();
        try {
            $validated = OAuthService::validateAuthorizeParams($raw);
        } catch (OAuthException $e) {
            return $this->oauthErrorResponse($e);
        }
        $auth = IdentityService::authenticateSession($req->cookie(IdentityService::USER_COOKIE));
        if ($auth === null || $auth['user']['status'] !== 'active') {
            $return = '/api/v1/oauth/authorize?' . http_build_query($raw);
            return Response::redirect(OAuthService::issuer() . '/account/login/?return=' . rawurlencode($return));
        }
        $user = $auth['user'];
        $consent = OAuthService::findConsent((int) $user['id'], (int) $validated['application_id']);
        if (!OAuthService::consentCovers($consent, $validated['scopes'])) {
            return Response::redirect(OAuthService::issuer() . '/account/consent/?' . http_build_query($raw));
        }
        $code = OAuthService::issueAuthorizationCode($validated, $user, $req->ipHash());
        return Response::redirect(OAuthService::buildRedirect($validated['redirect_uri'], ['code' => $code, 'state' => $validated['state']]));
    }

    public function consentInfo(Request $req, array $params): Response
    {
        try {
            $validated = OAuthService::validateAuthorizeParams($req->allQuery());
        } catch (OAuthException $e) {
            return Response::error($e->httpStatus ?: 400, $e->oauthError, $e->getMessage());
        }
        $auth = IdentityService::authenticateSession($req->cookie(IdentityService::USER_COOKIE));
        if ($auth === null || $auth['user']['status'] !== 'active') {
            $return = '/api/v1/oauth/authorize?' . http_build_query($req->allQuery());
            throw new ApiException(401, 'login_required', 'Sign in to your ARION account to continue.', ['return_url' => $return]);
        }
        return Response::data(OAuthService::consentInfo($validated, $auth['user']));
    }

    public function consent(Request $req, array $params): Response
    {
        $body = $req->body();
        try {
            $validated = OAuthService::validateAuthorizeParams($body);
        } catch (OAuthException $e) {
            return $this->oauthErrorResponse($e);
        }
        $decision = (string) ($body['decision'] ?? '');
        $url = OAuthService::decideConsent($req->user, $validated, $decision, $req->ipHash());
        return Response::data(['redirect_url' => $url, 'decision' => $decision]);
    }

    public function token(Request $req, array $params): Response
    {
        $body = $req->body();
        $grantType = (string) ($body['grant_type'] ?? '');
        try {
            $tokens = match ($grantType) {
                'authorization_code' => OAuthService::exchangeAuthorizationCode($body),
                'refresh_token' => OAuthService::refreshTokens($body),
                default => throw new OAuthException('unsupported_grant_type', 'Only authorization_code and refresh_token grants are supported.'),
            };
        } catch (OAuthException $e) {
            return $this->oauthErrorResponse($e);
        }
        return Response::json($tokens, 200, ['Cache-Control' => 'no-store', 'Pragma' => 'no-cache']);
    }

    public function userinfo(Request $req, array $params): Response
    {
        $token = $req->bearerToken();
        if ($token === null) {
            return Response::json(['error' => 'invalid_token', 'error_description' => 'Bearer access token required.'], 401, ['WWW-Authenticate' => 'Bearer error="invalid_token"', 'Cache-Control' => 'no-store']);
        }
        $ctx = OAuthService::authenticateAccessToken($token);
        if ($ctx === null) {
            return Response::json(['error' => 'invalid_token', 'error_description' => 'The access token is invalid, expired or revoked.'], 401, ['WWW-Authenticate' => 'Bearer error="invalid_token"', 'Cache-Control' => 'no-store']);
        }
        return Response::json(OAuthService::userinfo($ctx), 200, ['Cache-Control' => 'no-store']);
    }

    public function revoke(Request $req, array $params): Response
    {
        try {
            OAuthService::revoke($req->body(), $req->ipHash());
        } catch (OAuthException $e) {
            return $this->oauthErrorResponse($e);
        }
        return Response::json(new \stdClass(), 200, ['Cache-Control' => 'no-store']);
    }

    public function logout(Request $req, array $params): Response
    {
        $auth = IdentityService::authenticateSession($req->cookie(IdentityService::USER_COOKIE));
        if ($auth !== null) {
            IdentityService::revokeSession((int) $auth['user']['id'], (int) $auth['session']['id']);
        }
        IdentityService::clearCookie();
        $clientId = $req->queryString('client_id');
        $postLogout = $req->queryString('post_logout_redirect_uri');
        $safe = OAuthService::safePostLogoutRedirect($postLogout, $clientId);
        if ($safe !== null) {
            $state = $req->queryString('state');
            if ($state !== null && $state !== '') {
                $safe .= (str_contains($safe, '?') ? '&' : '?') . 'state=' . rawurlencode($state);
            }
            return Response::redirect($safe);
        }
        return Response::redirect(OAuthService::issuer() . '/');
    }
}
