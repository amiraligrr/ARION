<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AuthService;

final class AuthController extends Controller
{
    public function login(Request $req, array $params): Response
    {
        $body = $req->body();
        $login = $body['username'] ?? ($body['login'] ?? ($body['email'] ?? null));
        $password = $body['password'] ?? null;
        $errors = [];
        if (!is_string($login) || trim($login) === '') {
            $errors['username'][] = 'Username is required.';
        }
        if (!is_string($password) || $password === '') {
            $errors['password'][] = 'Password is required.';
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
        $result = AuthService::login(trim($login), $password, $req->ipHash(), $req->userAgent());
        $expiresTs = strtotime($result['expires_at'] . ' UTC') ?: (time() + 86400);
        setcookie(AuthService::SESSION_COOKIE, $result['token'], AuthService::cookieOptions($expiresTs));
        $req->owner = $result['owner'];
        return Response::data([
            'owner' => $result['owner'],
            'csrf_token' => $result['csrf_token'],
            'expires_at' => $result['expires_at'],
            'session_id' => $result['session']['id'],
        ]);
    }

    public function me(Request $req, array $params): Response
    {
        return Response::data([
            'owner' => $this->owner($req),
            'csrf_token' => $req->ownerSession['csrf_token'] ?? null,
            'expires_at' => $req->ownerSession['expires_at'] ?? null,
            'session_id' => $req->ownerSession['id'] ?? null,
        ]);
    }

    public function logout(Request $req, array $params): Response
    {
        AuthService::logout((int) $req->ownerSession['id'], $this->ownerId($req), $req->ipHash());
        AuthService::clearCookie();
        return Response::data(['success' => true]);
    }

    public function changePassword(Request $req, array $params): Response
    {
        $body = $req->body();
        $current = $body['current_password'] ?? null;
        $new = $body['new_password'] ?? null;
        if (!is_string($current) || $current === '') {
            throw ApiException::validation(['current_password' => ['Current password is required.']]);
        }
        if (!is_string($new) || $new === '') {
            throw ApiException::validation(['new_password' => ['New password is required.']]);
        }
        AuthService::changePassword($this->ownerId($req), (int) $req->ownerSession['id'], $current, $new, $req->ipHash());
        return Response::data(['success' => true, 'message' => 'Password updated. Other sessions were signed out.']);
    }

    public function sessions(Request $req, array $params): Response
    {
        return Response::data([
            'items' => AuthService::listSessions($this->ownerId($req), (int) $req->ownerSession['id']),
        ]);
    }

    public function revokeSession(Request $req, array $params): Response
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Session not found.');
        }
        $id = (int) $params['id'];
        AuthService::revokeSession($this->ownerId($req), $id, $req->ipHash());
        if ($id === (int) $req->ownerSession['id']) {
            AuthService::clearCookie();
        }
        return Response::data(['success' => true]);
    }

    public function updateProfile(Request $req, array $params): Response
    {
        $owner = AuthService::updateProfile($this->ownerId($req), $req->body(), $req->ipHash());
        return Response::data(['owner' => $owner]);
    }
}
