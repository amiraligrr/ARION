<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Core\Validator;
use Arion\Http\Controller;
use Arion\Services\AdService;
use Arion\Services\AppService;
use Arion\Services\AuditService;
use Arion\Services\CatalogService;
use Arion\Services\CloudSyncService;
use Arion\Services\GamificationService;
use Arion\Services\IdentityService;
use Arion\Services\IngestService;
use Arion\Services\OAuthService;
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

    /** Server-side or client-side daily app-open log (for apps that keep their own server/admin as well). */
    public function appOpen(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'analytics');
        return Response::data(IngestService::ingestAppOpen($app, $req->body(), $req->ipHash()));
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

    /** App-scoped, local-first cloud sync for a signed-in ARION user (public client key + OAuth bearer token). */
    public function sync(Request $req, array $params): Response
    {
        $app = $this->app($req);
        AppService::requireModule($app, 'cloud_sync');
        $ctx = $this->requireOAuthTokenForApp($req, $app);
        return Response::data(CloudSyncService::sync($app, $ctx['user'], $req->body()));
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

    /** Link the current SDK installation to an ARION account using an OAuth access token issued for this application. */
    public function identityLink(Request $req, array $params): Response
    {
        $app = $this->app($req);
        $ctx = $this->requireOAuthTokenForApp($req, $app);
        $v = Validator::validate($req->body(), ['installation_id' => 'required|string|min:6|max:80']);
        if (!preg_match('/^[A-Za-z0-9._:-]{6,80}$/', $v['installation_id'])) {
            throw ApiException::validation(['installation_id' => ['installation_id has an invalid format.']]);
        }
        $installation = RecordService::resolveInstallation($app, $v['installation_id']);
        $installationId = (int) $installation['id'];
        $user = $ctx['user'];
        $userId = (int) $user['id'];
        $scopes = $ctx['token']['scopes'];
        Database::transaction(function () use ($app, $installationId, $ctx, $user, $userId, $scopes, $v, $req): void {
            Database::execute('UPDATE installations SET arion_user_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$userId, $installationId]);
            $conn = Database::fetch('SELECT id FROM user_app_connections WHERE user_id = ? AND application_id = ?', [$userId, $app['id']]);
            if ($conn) {
                Database::execute(
                    'UPDATE user_app_connections SET client_db_id = ?, installation_id = ?, scopes = ?, status = "connected", disconnected_at = NULL, last_connected_at = UTC_TIMESTAMP() WHERE id = ?',
                    [$ctx['client']['id'], $installationId, json_encode(array_values($scopes)), $conn['id']]
                );
            } else {
                Database::execute(
                    'INSERT INTO user_app_connections (user_id, application_id, client_db_id, installation_id, scopes, first_connected_at, last_connected_at, status)
                     VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), "connected")',
                    [$userId, $app['id'], $ctx['client']['id'], $installationId, json_encode(array_values($scopes))]
                );
            }
            AuditService::log('user', (string) $userId, 'sdk.identity_linked', 'application', $app['app_id'], ['installation_id' => $v['installation_id']], $req->ipHash());
        });
        // Evaluate already-ingested events from this installation now that it is linked to the ARION user.
        // The evaluation is idempotent, so replays never duplicate unlocks or points.
        try {
            GamificationService::processInstallationEvents($app, $userId, $installationId);
        } catch (\Throwable $e) {
            error_log('[arion] historical gamification evaluation failed: ' . $e->getMessage());
        }
        return Response::data([
            'linked' => true,
            'claims' => OAuthService::claimsFor($user, $scopes, $ctx['client']['client_id']),
            'user' => IdentityService::serialize($user, true),
        ]);
    }

    /** Unlink the installation on SDK logout (consent/connection remains until disconnected in the portal). */
    public function identityUnlink(Request $req, array $params): Response
    {
        $app = $this->app($req);
        $ctx = $this->requireOAuthTokenForApp($req, $app);
        $v = Validator::validate($req->body(), ['installation_id' => 'required|string|min:6|max:80']);
        $installation = Database::fetch('SELECT id FROM installations WHERE application_id = ? AND installation_uid = ?', [$app['id'], $v['installation_id']]);
        if ($installation) {
            $installationId = (int) $installation['id'];
            Database::execute('UPDATE installations SET arion_user_id = NULL, updated_at = UTC_TIMESTAMP() WHERE id = ? AND arion_user_id = ?', [$installationId, $ctx['user']['id']]);
            Database::execute('UPDATE user_app_connections SET installation_id = NULL WHERE user_id = ? AND application_id = ? AND installation_id = ?', [$ctx['user']['id'], $app['id'], $installationId]);
        }
        AuditService::log('user', (string) $ctx['user']['id'], 'sdk.identity_unlinked', 'application', $app['app_id'], ['installation_id' => $v['installation_id']], $req->ipHash());
        return Response::data(['unlinked' => true]);
    }

    private function requireOAuthTokenForApp(Request $req, array $app): array
    {
        $token = $req->bearerToken();
        if ($token === null) {
            throw new ApiException(401, 'invalid_token', 'Bearer access token is required.');
        }
        $ctx = OAuthService::authenticateAccessToken($token);
        if ($ctx === null) {
            throw new ApiException(401, 'invalid_token', 'The access token is invalid, expired or revoked.');
        }
        if ((int) $ctx['client']['application_id'] !== (int) $app['id']) {
            throw ApiException::forbidden('The access token was issued for a different application.', 'token_audience_mismatch');
        }
        return $ctx;
    }
}
