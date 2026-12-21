<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AdService;
use Arion\Services\AppService;
use Arion\Services\AuditService;

final class AdsController extends Controller
{
    public function index(Request $req, array $params): Response
    {
        $items = AdService::listCampaigns($req->queryString('app_id'), $req->queryString('status'));
        return Response::data(['items' => $items]);
    }

    public function store(Request $req, array $params): Response
    {
        $campaign = AdService::create($req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($campaign, null, 201);
    }

    public function show(Request $req, array $params): Response
    {
        return Response::data(AdService::detail(
            $this->campaignId($params),
            $req->queryString('from'),
            $req->queryString('to')
        ));
    }

    public function update(Request $req, array $params): Response
    {
        $campaign = AdService::update($this->campaignId($params), $req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($campaign);
    }

    public function toggle(Request $req, array $params): Response
    {
        $active = $req->input('active');
        if (!is_bool($active)) {
            throw ApiException::validation(['active' => ['active must be a boolean.']]);
        }
        return Response::data(AdService::toggle($this->campaignId($params), $active, $this->ownerId($req), $req->ipHash()));
    }

    public function destroy(Request $req, array $params): Response
    {
        AdService::delete($this->campaignId($params), $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function performance(Request $req, array $params): Response
    {
        return Response::data(AdService::performance(
            $req->queryString('from'),
            $req->queryString('to'),
            $req->queryString('app_id')
        ));
    }

    public function placements(Request $req, array $params): Response
    {
        $apps = Database::fetchAll('SELECT id, app_id, name, icon_path FROM applications ORDER BY name');
        $rows = Database::fetchAll("SELECT application_id, value FROM remote_configs WHERE config_key = 'ad_placements'");
        $map = [];
        foreach ($rows as $r) {
            $map[(int) $r['application_id']] = json_decode((string) $r['value'], true) ?? [];
        }
        $items = array_map(fn (array $a) => [
            'app_id' => $a['app_id'],
            'name' => $a['name'],
            'icon_url' => AppService::iconUrl($a),
            'placements' => (object) ($map[(int) $a['id']] ?? []),
        ], $apps);
        return Response::data([
            'note' => 'Tapsell remains an independent advertising SDK. Placements routed to "tapsell" are handled by Tapsell only; placements routed to "arion" use ARION internal campaigns. ARION never fakes rewarded videos or reward confirmations.',
            'apps' => $items,
        ]);
    }

    private function campaignId(array $params): int
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Campaign not found.', 'campaign_not_found');
        }
        return (int) $params['id'];
    }
}
