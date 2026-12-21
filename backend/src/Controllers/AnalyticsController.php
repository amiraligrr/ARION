<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AnalyticsService;

final class AnalyticsController extends Controller
{
    public function overview(Request $req, array $params): Response
    {
        $filters = [
            'from' => $req->queryString('from'),
            'to' => $req->queryString('to'),
            'app_id' => $req->queryString('app_id'),
            'version' => $req->queryString('version'),
            'event_name' => $req->queryString('event_name'),
        ];
        return Response::data(AnalyticsService::analytics($filters));
    }

    public function versions(Request $req, array $params): Response
    {
        $appDbId = AnalyticsService::resolveAppDbId($req->queryString('app_id'));
        return Response::data(['items' => AnalyticsService::versions($appDbId)]);
    }

    public function events(Request $req, array $params): Response
    {
        $filters = [
            'app_id' => $req->queryString('app_id'),
            'name' => $req->queryString('name'),
            'version' => $req->queryString('version'),
            'installation_id' => $req->queryString('installation_id'),
            'session_uid' => $req->queryString('session_uid'),
            'search' => $req->queryString('search'),
            'from' => $req->queryString('from'),
            'to' => $req->queryString('to'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ];
        $result = AnalyticsService::eventsList($filters);
        return Response::data($result['items'], [
            'page' => $result['page'],
            'per_page' => $result['per_page'],
            'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
            'range' => $result['range'],
        ]);
    }

    public function eventShow(Request $req, array $params): Response
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Event not found.', 'event_not_found');
        }
        return Response::data(AnalyticsService::eventDetail((int) $params['id']));
    }

    public function users(Request $req, array $params): Response
    {
        $filters = [
            'app_id' => $req->queryString('app_id'),
            'search' => $req->queryString('search'),
            'version' => $req->queryString('version'),
            'identified' => $req->queryString('identified'),
            'from' => $req->queryString('from'),
            'to' => $req->queryString('to'),
            'sort' => $req->queryString('sort'),
            'order' => $req->queryString('order'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ];
        $result = AnalyticsService::usersList($filters);
        return Response::data($result['items'], [
            'page' => $result['page'],
            'per_page' => $result['per_page'],
            'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
        ]);
    }

    public function userShow(Request $req, array $params): Response
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('User installation not found.', 'user_not_found');
        }
        return Response::data(AnalyticsService::userDetail((int) $params['id']));
    }

    public function sessions(Request $req, array $params): Response
    {
        $filters = [
            'app_id' => $req->queryString('app_id'),
            'installation_id' => $req->queryString('installation_id'),
            'search' => $req->queryString('search'),
            'version' => $req->queryString('version'),
            'from' => $req->queryString('from'),
            'to' => $req->queryString('to'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ];
        $result = AnalyticsService::sessionsList($filters);
        return Response::data($result['items'], [
            'page' => $result['page'],
            'per_page' => $result['per_page'],
            'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
            'range' => $result['range'],
        ]);
    }

    public function sessionShow(Request $req, array $params): Response
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Session not found.', 'session_not_found');
        }
        return Response::data(AnalyticsService::sessionDetail((int) $params['id']));
    }
}
