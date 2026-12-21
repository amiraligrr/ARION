<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\DocsService;
use Arion\Services\HealthService;

final class HealthController extends Controller
{
    public function health(Request $req, array $params): Response
    {
        $response = Response::json(HealthService::publicHealth());
        $response->headers['Cache-Control'] = 'no-store';
        return $response;
    }

    public function openapi(Request $req, array $params): Response
    {
        $response = Response::text(DocsService::openapi(), 200, 'application/yaml; charset=utf-8');
        $response->headers['Cache-Control'] = 'public, max-age=300';
        $response->headers['Content-Disposition'] = 'inline; filename="arion-openapi.yaml"';
        return $response;
    }
}
