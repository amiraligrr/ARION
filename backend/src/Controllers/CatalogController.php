<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\CatalogService;

final class CatalogController extends Controller
{
    public function index(Request $req, array $params): Response
    {
        return Response::data(['items' => CatalogService::adminList()]);
    }

    public function update(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) ($params['id'] ?? ''));
        $updated = CatalogService::update($app, $req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($updated);
    }

    public function reorder(Request $req, array $params): Response
    {
        $ids = $req->input('ids');
        if (!is_array($ids)) {
            $ids = [];
        }
        return Response::data(['items' => CatalogService::reorder($ids, $this->ownerId($req), $req->ipHash())]);
    }
}
