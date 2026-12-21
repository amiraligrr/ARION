<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AdService;
use Arion\Services\AppService;
use Arion\Services\CatalogService;
use Arion\Services\IngestService;
use Arion\Services\RecordService;
use Arion\Services\RemoteConfigService;
use Arion\Services\SchemaService;

final class SdkController extends Controller
{
    public function connect(Request $req, array $params): Response
    {
        $app = $this->app($req);
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        $minSdk = (string) ($config['config']->min_sdk_version ?? '1.0.0');
        $serverSdk = AppService::currentSdkVersion();
        $sdkVersion = (string) $req->input('sdk_version', '');
        if ($sdkVersion !== '' && version_compare($sdkVersion, $minSdk, '<')) {
            // Still allow connection but inform the client clearly; the SDK reports this state.
            $result = IngestService::connect($app, $req->body(), $req->ipHash());
            $result['sdk']['update_required'] = true;
            return Response::data($result);
        }
        return Response::data(IngestService::connect($app, $req->body(), $req->ipHash()));
    }

    public function events(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'analytics');
        return Response::data(IngestService::ingestEvents($app, $req->body(), $req->ipHash()));
    }

    public function identify(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'analytics');
        return Response::data(IngestService::identify($app, $req->body()));
    }

    public function schemas(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'records');
        return Response::data(['items' => SchemaService::listForClient((int) $app['id'])]);
    }

    public function records(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'records');
        $result = RecordService::createFromClient($app, $req->body());
        return Response::data($result, null, 201);
    }

    public function ourApps(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'our_apps');
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        if (($config['config']->our_apps_enabled ?? true) === false) {
            return Response::data(['items' => []]);
        }
        return Response::data(['items' => CatalogService::clientCatalog($app)]);
    }

    public function ads(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'ads');
        $placement = (string) $req->queryString('placement', '');
        if ($placement === '') {
            throw ApiException::validation(['placement' => ['The placement query parameter is required.']]);
        }
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        if (($config['config']->ads_enabled ?? true) === false) {
            return Response::data(['campaigns' => []]);
        }
        $campaigns = AdService::eligibleForClient(
            $app,
            $placement,
            $req->queryString('installation_id'),
            $req->queryString('session_id'),
            $req->queryInt('limit', 3, 1, 5)
        );
        return Response::data(['campaigns' => $campaigns]);
    }

    public function impression(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'ads');
        return Response::data(AdService::recordImpression($app, $req->body()));
    }

    public function click(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'ads');
        return Response::data(AdService::recordClick($app, $req->body()));
    }

    public function config(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'remote_config');
        $payload = RemoteConfigService::clientPayload((int) $app['id']);
        $etag = '"' . sha1($app['app_id'] . ':' . $payload['version']) . '"';
        if ($req->header('if-none-match') === $etag) {
            $response = new Response();
            $response->status = 304;
            $response->headers = ['ETag' => $etag, 'Cache-Control' => 'private, max-age=60'];
            return $response;
        }
        $response = Response::data($payload);
        $response->headers['ETag'] = $etag;
        $response->headers['Cache-Control'] = 'private, max-age=60';
        return $response;
    }

    public function errors(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'error_reports');
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        if (($config['config']->error_reporting_enabled ?? true) === false) {
            return Response::data(['accepted' => false, 'reason' => 'disabled']);
        }
        $result = IngestService::ingestError($app, $req->body());
        return Response::data($result, null, 201);
    }
}
