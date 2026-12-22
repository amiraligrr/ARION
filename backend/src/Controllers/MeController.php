<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\GamificationService;
use Arion\Services\IdentityService;
use Arion\Services\OAuthService;
use Arion\Services\PortalService;
use Arion\Services\SupportService;

/**
 * End-user APIs usable from the portal (session cookie) or connected Android apps (OAuth bearer token).
 */
final class MeController extends Controller
{
    public function profile(Request $req, array $params): Response
    {
        if ($req->oauth !== null) {
            return Response::data(OAuthService::userinfo($req->oauth));
        }
        return Response::data(IdentityService::serialize($req->user, true));
    }

    public function apps(Request $req, array $params): Response
    {
        return Response::data(['items' => PortalService::connectedApps($req->user)]);
    }

    public function activity(Request $req, array $params): Response
    {
        return Response::data(PortalService::activity($req->user, $req->queryInt('days', 30, 1, 180)));
    }

    public function achievements(Request $req, array $params): Response
    {
        $items = GamificationService::userAchievements($req->user, $req->queryString('app_id'));
        return Response::data(['items' => $items, 'unlocked' => count(array_filter($items, fn (array $a) => $a['unlocked'])), 'total' => count($items)]);
    }

    /** Replace the user's featured/showcased achievements (max 5, unlocked only). */
    public function featuredAchievements(Request $req, array $params): Response
    {
        $items = GamificationService::setFeaturedAchievements($req->user, $req->body());
        return Response::data(['items' => $items]);
    }

    public function points(Request $req, array $params): Response
    {
        return Response::data(GamificationService::pointsSummary($req->user, $req->queryInt('history_limit', 50, 1, 200)));
    }

    public function leaderboard(Request $req, array $params): Response
    {
        $data = GamificationService::leaderboard(
            (string) $req->queryString('period', 'global'),
            $req->queryString('app_id'),
            $req->queryInt('limit', 50, 1, 100)
        );
        return Response::data($data);
    }

    public function supportTickets(Request $req, array $params): Response
    {
        $result = SupportService::listUserTickets($req->user, [
            'status' => $req->queryString('status'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 15, 1, 50),
        ]);
        return Response::data($result['items'], [
            'page' => $result['page'], 'per_page' => $result['per_page'], 'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
        ]);
    }

    public function createSupportTicket(Request $req, array $params): Response
    {
        $forcedAppId = $req->oauth !== null ? (int) $req->oauth['client']['application_id'] : null;
        $ticket = SupportService::createTicket($req->user, $req->body(), $forcedAppId, $req->ipHash());
        return Response::data($ticket, null, 201);
    }

    public function showSupportTicket(Request $req, array $params): Response
    {
        return Response::data(SupportService::userTicketDetail($req->user, $this->intParam($params, 'id', 'ticket_not_found')));
    }

    public function replySupportTicket(Request $req, array $params): Response
    {
        $ticket = SupportService::userReply($req->user, $this->intParam($params, 'id', 'ticket_not_found'), $req->body(), $req->ipHash());
        return Response::data($ticket);
    }

    public function supportAttachment(Request $req, array $params): Response
    {
        $row = SupportService::attachmentForUser($req->user, $this->intParam($params, 'id', 'attachment_not_found'));
        $path = SupportService::attachmentPath($row);
        $response = Response::file($path, (string) $row['mime']);
        $response->headers['Cache-Control'] = 'private, no-store';
        return $response;
    }

    private function intParam(array $params, string $key, string $notFoundCode): int
    {
        if (!ctype_digit((string) ($params[$key] ?? ''))) {
            throw ApiException::notFound('Resource not found.', $notFoundCode);
        }
        return (int) $params[$key];
    }
}
