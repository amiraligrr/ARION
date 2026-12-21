<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\RemoteConfigService;

final class ConfigController extends Controller
{
    public function index(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $req->queryString('app_id', ''));
        $data = RemoteConfigService::listForApp((int) $app['id']);
        return Response::data([
            'app' => [
                'app_id' => $app['app_id'],
                'name' => $app['name'],
                'package_name' => $app['package_name'],
                'config_version' => (int) $app['config_version'],
                'icon_url' => AppService::iconUrl($app),
            ],
            'version' => $data['version'],
            'items' => $data['items'],
            'history' => RemoteConfigService::history((int) $app['id'], null, 20),
        ]);
    }

    public function set(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) ($params['app_id'] ?? ''));
        $key = (string) ($params['key'] ?? '');
        $body = $req->body();
        if (!array_key_exists('value', $body)) {
            throw ApiException::validation(['value' => ['The value field is required.']]);
        }
        $type = isset($body['type']) && is_string($body['type']) ? $body['type'] : null;
        $description = isset($body['description']) && is_string($body['description']) ? $body['description'] : null;
        $note = isset($body['note']) && is_string($body['note']) ? $body['note'] : null;
        if ($type !== null && !in_array($type, RemoteConfigService::TYPES, true)) {
            throw ApiException::validation(['type' => ['Type must be one of: ' . implode(', ', RemoteConfigService::TYPES) . '.']]);
        }
        $result = RemoteConfigService::set(
            (int) $app['id'],
            $key,
            $body['value'],
            $type,
            $description,
            $this->ownerId($req),
            $note,
            $req->ipHash()
        );
        return Response::data($result);
    }

    public function destroy(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) ($params['app_id'] ?? ''));
        RemoteConfigService::delete((int) $app['id'], (string) ($params['key'] ?? ''), $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function history(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) ($params['app_id'] ?? ''));
        return Response::data([
            'items' => RemoteConfigService::history(
                (int) $app['id'],
                $req->queryString('key'),
                $req->queryInt('limit', 100, 1, 300)
            ),
        ]);
    }
}
