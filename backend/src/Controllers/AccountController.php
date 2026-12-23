<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\RateLimiter;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\IdentityService;
use Arion\Services\PortalService;

final class AccountController extends Controller
{
    private function throttle(Request $req, string $bucket, int $limit): void
    {
        $rl = RateLimiter::hit($bucket . ':' . $req->ipHash(), $limit, 60);
        if (!$rl['allowed']) {
            throw ApiException::tooManyRequests($rl['retry_after']);
        }
        $req->rateLimit = $rl;
    }

    public function lookup(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_lookup_ip', 30);
        $result = IdentityService::lookup((string) $req->input('phone', ''));
        $this->throttle($req, 'account_lookup_phone:' . $result['phone'], 15);
        return Response::data($result);
    }

    public function requestOtp(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_otp_ip', 15);
        $result = IdentityService::requestOtp(
            (string) $req->input('phone', ''),
            (string) $req->input('purpose', 'register'),
            $req->ipHash()
        );
        return Response::data($result);
    }

    public function verifyOtp(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_verify_ip', 30);
        $result = IdentityService::verifyOtp(
            (string) $req->input('phone', ''),
            (string) $req->input('purpose', 'register'),
            (string) $req->input('code', ''),
            $req->ipHash()
        );
        return Response::data($result);
    }

    public function register(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_register_ip', 10);
        $result = IdentityService::register($req->body(), $req->ipHash(), $req->userAgent());
        $expiresTs = strtotime($result['session']['expires_at'] . ' UTC') ?: (time() + 30 * 86400);
        setcookie(IdentityService::USER_COOKIE, $result['session']['token'], IdentityService::cookieOptions($expiresTs));
        $req->user = IdentityService::findById((int) $result['user']['id']);
        return Response::data([
            'user' => $result['user'],
            'csrf_token' => $result['csrf_token'],
            'expires_at' => $result['session']['expires_at'],
            'session_id' => $result['session']['id'],
        ], null, 201);
    }

    public function login(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_login_ip', 30);
        $phone = $req->input('phone', '');
        $password = $req->input('password', '');
        if (!is_string($phone) || trim($phone) === '' || !is_string($password) || $password === '') {
            throw ApiException::validation(['phone' => ['Phone number and password are required.']]);
        }
        $result = IdentityService::login($phone, $password, $req->ipHash(), $req->userAgent());
        $expiresTs = strtotime($result['session']['expires_at'] . ' UTC') ?: (time() + 30 * 86400);
        setcookie(IdentityService::USER_COOKIE, $result['session']['token'], IdentityService::cookieOptions($expiresTs));
        $req->user = IdentityService::findById((int) $result['user']['id']);
        return Response::data([
            'user' => $result['user'],
            'csrf_token' => $result['csrf_token'],
            'expires_at' => $result['session']['expires_at'],
            'session_id' => $result['session']['id'],
        ]);
    }

    public function banAppeal(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_ban_appeal_ip', 10);
        $token = $req->input('ban_token', '');
        $message = $req->input('message', '');
        if (!is_string($token) || $token === '') {
            throw ApiException::validation(['ban_token' => ['A ban appeal token is required. Sign in again to get a fresh link.']]);
        }
        if (!is_string($message)) {
            throw ApiException::validation(['message' => ['Message is required.']]);
        }
        $result = IdentityService::banAppeal($token, $message, $req->ipHash());
        return Response::data($result, null, 201);
    }

    public function resetPassword(Request $req, array $params): Response
    {
        $this->throttle($req, 'account_reset_ip', 15);
        IdentityService::resetPassword($req->body(), $req->ipHash());
        return Response::data(['success' => true, 'message' => 'Password updated. You can sign in now.']);
    }

    public function me(Request $req, array $params): Response
    {
        $user = $req->user;
        return Response::data([
            'user' => IdentityService::serialize($user, true),
            'csrf_token' => $req->userSession['csrf_token'] ?? null,
            'expires_at' => $req->userSession['expires_at'] ?? null,
            'session_id' => $req->userSession['id'] ?? null,
        ]);
    }

    public function logout(Request $req, array $params): Response
    {
        IdentityService::revokeSession((int) $req->user['id'], (int) $req->userSession['id']);
        IdentityService::clearCookie();
        return Response::data(['success' => true]);
    }

    public function changePassword(Request $req, array $params): Response
    {
        $current = $req->input('current_password');
        $new = $req->input('new_password');
        if (!is_string($current) || $current === '') {
            throw ApiException::validation(['current_password' => ['Current password is required.']]);
        }
        if (!is_string($new) || $new === '') {
            throw ApiException::validation(['new_password' => ['New password is required.']]);
        }
        IdentityService::changePassword((int) $req->user['id'], (int) $req->userSession['id'], $current, $new, $req->ipHash());
        return Response::data(['success' => true, 'message' => 'Password updated. Other sessions were signed out.']);
    }

    public function sessions(Request $req, array $params): Response
    {
        return Response::data(['items' => IdentityService::listSessions((int) $req->user['id'], (int) $req->userSession['id'])]);
    }

    public function revokeSession(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        if (!IdentityService::revokeSession((int) $req->user['id'], $id)) {
            throw ApiException::notFound('Session not found.', 'session_not_found');
        }
        if ($id === (int) $req->userSession['id']) {
            IdentityService::clearCookie();
        }
        return Response::data(['success' => true]);
    }

    public function updateProfile(Request $req, array $params): Response
    {
        $user = IdentityService::updateProfile($req->user, $req->body(), $req->ipHash());
        return Response::data(['user' => $user]);
    }

    public function updatePrivacy(Request $req, array $params): Response
    {
        $privacy = IdentityService::updatePrivacy($req->user, $req->body(), $req->ipHash());
        return Response::data(['privacy' => $privacy]);
    }

    public function deleteRequest(Request $req, array $params): Response
    {
        $password = $req->input('password');
        if (!is_string($password) || $password === '') {
            throw ApiException::validation(['password' => ['Password is required to confirm account deletion.']]);
        }
        $result = IdentityService::requestDeletion((int) $req->user['id'], $password, $req->ipHash());
        IdentityService::clearCookie();
        return Response::data($result);
    }

    public function overview(Request $req, array $params): Response
    {
        return Response::data(PortalService::overview($req->user));
    }

    public function apps(Request $req, array $params): Response
    {
        return Response::data(['items' => PortalService::connectedApps($req->user)]);
    }

    public function disconnectApp(Request $req, array $params): Response
    {
        PortalService::disconnectApp($req->user, (string) ($params['app_id'] ?? ''), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function publicApps(Request $req, array $params): Response
    {
        return Response::data(['items' => PortalService::publicApps()]);
    }

    public function avatar(Request $req, array $params): Response
    {
        $user = IdentityService::requireByPublicId((string) ($params['id'] ?? ''));
        if (!empty($user['avatar_path'])) {
            $path = \Arion\Services\AppService::uploadDir() . '/' . ltrim((string) $user['avatar_path'], '/');
            if (is_file($path)) {
                $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path) ?: 'image/png';
                $response = Response::file($path, $mime);
                $response->headers['Cache-Control'] = 'public, max-age=3600';
                return $response;
            }
        }
        $response = Response::text(IdentityService::avatarSvg($user), 200, 'image/svg+xml; charset=utf-8');
        $response->headers['Cache-Control'] = 'public, max-age=3600';
        return $response;
    }
}
