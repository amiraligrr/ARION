<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\SupportService;

final class SupportAdminController extends Controller
{
    public function index(Request $req, array $params): Response
    {
        $result = SupportService::ownerList([
            'status' => $req->queryString('status'),
            'priority' => $req->queryString('priority'),
            'app_id' => $req->queryString('app_id'),
            'search' => $req->queryString('search'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ]);
        return Response::data($result['items'], [
            'page' => $result['page'], 'per_page' => $result['per_page'], 'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
            'status_counts' => $result['status_counts'],
        ]);
    }

    public function show(Request $req, array $params): Response
    {
        return Response::data(SupportService::ownerDetail($this->ticketId($params)));
    }

    public function reply(Request $req, array $params): Response
    {
        return Response::data(SupportService::ownerReply($this->ticketId($params), $req->body(), $this->ownerId($req), $req->ipHash()));
    }

    public function update(Request $req, array $params): Response
    {
        return Response::data(SupportService::ownerUpdate($this->ticketId($params), $req->body(), $this->ownerId($req), $req->ipHash()));
    }

    public function attachment(Request $req, array $params): Response
    {
        $id = (int) ($params['id'] ?? 0);
        $row = SupportService::attachmentForOwner($id);
        $path = SupportService::attachmentPath($row);
        $response = Response::file($path, (string) $row['mime']);
        $response->headers['Cache-Control'] = 'private, no-store';
        return $response;
    }

    private function ticketId(array $params): int
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Support ticket not found.', 'ticket_not_found');
        }
        return (int) $params['id'];
    }
}
