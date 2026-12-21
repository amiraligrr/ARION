<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\GamificationService;
use Arion\Services\IdentityService;

final class GamificationAdminController extends Controller
{
    public function achievements(Request $req, array $params): Response
    {
        $appDbId = null;
        if (($appId = $req->queryString('app_id')) !== null) {
            $appDbId = (int) AppService::requireRaw($appId)['id'];
        }
        return Response::data(['items' => GamificationService::listAchievements($appDbId)]);
    }

    public function storeAchievement(Request $req, array $params): Response
    {
        return Response::data(GamificationService::createAchievement($req->body(), $this->ownerId($req), $req->ipHash()), null, 201);
    }

    public function showAchievement(Request $req, array $params): Response
    {
        return Response::data(GamificationService::findAchievement((int) ($params['id'] ?? 0)));
    }

    public function updateAchievement(Request $req, array $params): Response
    {
        $ach = GamificationService::findAchievement((int) ($params['id'] ?? 0));
        return Response::data(GamificationService::updateAchievement($ach, $req->body(), $this->ownerId($req), $req->ipHash()));
    }

    public function deleteAchievement(Request $req, array $params): Response
    {
        $ach = GamificationService::findAchievement((int) ($params['id'] ?? 0));
        GamificationService::deleteAchievement($ach, $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function pointRules(Request $req, array $params): Response
    {
        return Response::data(['items' => GamificationService::listPointRules()]);
    }

    public function storePointRule(Request $req, array $params): Response
    {
        return Response::data(GamificationService::createPointRule($req->body(), $this->ownerId($req), $req->ipHash()), null, 201);
    }

    public function updatePointRule(Request $req, array $params): Response
    {
        $rule = GamificationService::findPointRule((int) ($params['id'] ?? 0));
        return Response::data(GamificationService::updatePointRule($rule, $req->body(), $this->ownerId($req), $req->ipHash()));
    }

    public function deletePointRule(Request $req, array $params): Response
    {
        $rule = GamificationService::findPointRule((int) ($params['id'] ?? 0));
        GamificationService::deletePointRule($rule, $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function ledger(Request $req, array $params): Response
    {
        $result = GamificationService::ledger([
            'user_id' => $req->queryString('user_id'),
            'app_id' => $req->queryString('app_id'),
            'source_type' => $req->queryString('source_type'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ]);
        return Response::data($result['items'], [
            'page' => $result['page'], 'per_page' => $result['per_page'], 'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
        ]);
    }

    public function adjustPoints(Request $req, array $params): Response
    {
        $userId = $req->input('user_id');
        if (!is_string($userId) || $userId === '') {
            throw ApiException::validation(['user_id' => ['user_id is required.']]);
        }
        $user = IdentityService::requireByPublicId($userId);
        $points = $req->input('points');
        if (is_string($points) && preg_match('/^-?\d+$/', $points)) {
            $points = (int) $points;
        }
        if (!is_int($points)) {
            throw ApiException::validation(['points' => ['Points must be an integer.']]);
        }
        $reason = $req->input('reason');
        if (!is_string($reason)) {
            throw ApiException::validation(['reason' => ['Reason is required.']]);
        }
        return Response::data(GamificationService::adjustPoints($user, $points, $reason, $this->ownerId($req), $req->ipHash()));
    }

    public function leaderboard(Request $req, array $params): Response
    {
        return Response::data(GamificationService::leaderboard(
            (string) $req->queryString('period', 'global'),
            $req->queryString('app_id'),
            $req->queryInt('limit', 50, 1, 100)
        ));
    }

    public function snapshots(Request $req, array $params): Response
    {
        return Response::data(['items' => GamificationService::snapshots()]);
    }

    public function createSnapshot(Request $req, array $params): Response
    {
        $count = GamificationService::snapshotLeaderboards();
        return Response::data(['created' => $count, 'items' => GamificationService::snapshots()], null, 201);
    }
}
