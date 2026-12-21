<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Core\Validator;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\AuditService;
use Arion\Services\IntegrationDocService;
use Arion\Services\RemoteConfigService;
use Arion\Services\SchemaService;

final class AppController extends Controller
{
    private const PACKAGE_PATTERN = '/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/';
    private const VERSION_PATTERN = '/^[0-9A-Za-z][0-9A-Za-z._+-]{0,39}$/';

    public function index(Request $req, array $params): Response
    {
        $filters = [
            'search' => $req->queryString('search'),
            'status' => $req->queryString('status'),
            'category' => $req->queryString('category'),
        ];
        $apps = AppService::list($filters);
        $all = AppService::list();
        $summary = [
            'total' => count($all),
            'active' => count(array_filter($all, fn (array $a) => $a['status'] === 'active')),
            'disabled' => count(array_filter($all, fn (array $a) => $a['status'] === 'disabled')),
            'connected' => count(array_filter($all, fn (array $a) => $a['connection_status'] === 'connected')),
        ];
        return Response::data(['items' => $apps, 'summary' => $summary]);
    }

    public function store(Request $req, array $params): Response
    {
        $body = $req->body();
        $v = Validator::validate($body, [
            'name' => 'required|string|min:2|max:120',
            'package_name' => 'required|string|max:190',
            'description' => 'nullable|string|max:2000',
            'category' => 'nullable|string|in:' . implode(',', AppService::CATEGORIES),
            'icon' => 'nullable|string',
            'current_version' => 'nullable|string|max:40',
            'myket_url' => 'nullable|url|max:500',
            'bazaar_url' => 'nullable|url|max:500',
            'website_url' => 'nullable|url|max:500',
            'modules' => 'nullable|array',
        ]);
        if (!preg_match(self::PACKAGE_PATTERN, $v['package_name'])) {
            throw ApiException::validation(['package_name' => ['Package name must be a valid Android application ID (e.g. com.amiraligrr.app).']]);
        }
        if (isset($v['current_version']) && !preg_match(self::VERSION_PATTERN, $v['current_version'])) {
            throw ApiException::validation(['current_version' => ['Version may contain letters, numbers, dot, underscore, plus and dash (max 40 chars).']]);
        }
        $modules = [];
        if (isset($v['modules'])) {
            foreach ($v['modules'] as $key => $enabled) {
                if (!array_key_exists($key, AppService::MODULES)) {
                    throw ApiException::validation(['modules' => ["Unknown module: {$key}."]]);
                }
                if (!is_bool($enabled)) {
                    throw ApiException::validation(['modules' => ["Module {$key} must be a boolean."]]);
                }
                $modules[$key] = $enabled;
            }
        }
        $data = $v;
        $data['modules'] = $modules;
        $data['category'] = $v['category'] ?? 'other';
        $data['description'] = $v['description'] ?? '';
        $data['current_version'] = $v['current_version'] ?? '1.0.0';
        $result = AppService::register($data, $this->ownerId($req), $req->ipHash());
        return Response::data($result, null, 201);
    }

    public function show(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        return Response::data(AppService::detail($app));
    }

    public function update(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $body = $req->body();
        $rules = [];
        foreach (['name' => 'sometimes|string|min:2|max:120', 'package_name' => 'sometimes|string|max:190', 'description' => 'nullable|string|max:2000', 'category' => 'nullable|string|in:' . implode(',', AppService::CATEGORIES), 'current_version' => 'nullable|string|max:40', 'myket_url' => 'nullable|url|max:500', 'bazaar_url' => 'nullable|url|max:500', 'website_url' => 'nullable|url|max:500', 'icon' => 'nullable|string'] as $field => $rule) {
            if (array_key_exists($field, $body)) {
                $rules[$field] = $rule;
            }
        }
        if ($rules === []) {
            return Response::data(AppService::serialize($app));
        }
        $v = Validator::validate($body, $rules);
        foreach (['name', 'package_name'] as $requiredText) {
            if (array_key_exists($requiredText, $body) && (!is_string($body[$requiredText]) || trim($body[$requiredText]) === '')) {
                throw ApiException::validation([$requiredText => ['This field cannot be empty.']]);
            }
        }
        if (isset($v['package_name']) && !preg_match(self::PACKAGE_PATTERN, $v['package_name'])) {
            throw ApiException::validation(['package_name' => ['Package name must be a valid Android application ID.']]);
        }
        if (isset($v['current_version']) && $v['current_version'] !== null && !preg_match(self::VERSION_PATTERN, $v['current_version'])) {
            throw ApiException::validation(['current_version' => ['Invalid version format.']]);
        }
        if (array_key_exists('category', $body) && ($v['category'] ?? null) === null) {
            throw ApiException::validation(['category' => ['Category cannot be empty.']]);
        }
        if (array_key_exists('current_version', $body) && ($v['current_version'] ?? null) === null) {
            throw ApiException::validation(['current_version' => ['Version cannot be empty.']]);
        }
        // Preserve explicit nulls for optional URLs so they can be cleared.
        foreach (['description', 'myket_url', 'bazaar_url', 'website_url', 'category', 'current_version'] as $field) {
            if (array_key_exists($field, $body) && $body[$field] === null) {
                $v[$field] = null;
            }
        }
        if (array_key_exists('icon', $body) && is_string($body['icon']) && $body['icon'] !== '') {
            $v['icon'] = $body['icon'];
        }
        $updated = AppService::update($app, $v, $this->ownerId($req), $req->ipHash());
        return Response::data($updated);
    }

    public function status(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $status = $req->input('status');
        if (!in_array($status, ['active', 'disabled'], true)) {
            throw ApiException::validation(['status' => ['Status must be active or disabled.']]);
        }
        return Response::data(AppService::setStatus($app, $status, $this->ownerId($req), $req->ipHash()));
    }

    public function regenerateKey(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        return Response::data(AppService::regenerateKey($app, $this->ownerId($req), $req->ipHash()));
    }

    public function revealKey(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        return Response::data(AppService::revealKey($app, $this->ownerId($req), $req->ipHash()));
    }

    public function getModules(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        return Response::data(['modules' => AppService::modulesForApp((int) $app['id'])]);
    }

    public function setModules(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $modules = $req->input('modules');
        if (!is_array($modules)) {
            throw ApiException::validation(['modules' => ['modules must be an object mapping module keys to booleans.']]);
        }
        return Response::data(AppService::setModules($app, $modules, $this->ownerId($req), $req->ipHash()));
    }

    public function icon(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        if (!empty($app['icon_path'])) {
            $path = AppService::uploadDir() . '/' . ltrim((string) $app['icon_path'], '/');
            if (is_file($path)) {
                $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path) ?: 'image/png';
                $response = Response::file($path, $mime);
                $response->headers['Cache-Control'] = 'public, max-age=3600';
                return $response;
            }
        }
        $response = Response::text(AppService::iconSvg($app), 200, 'image/svg+xml; charset=utf-8');
        $response->headers['Cache-Control'] = 'public, max-age=3600';
        return $response;
    }

    public function aiInstructions(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $key = AppService::revealKeyForInstructions($app);
        $modules = AppService::modulesForApp((int) $app['id']);
        $schemas = SchemaService::listAll((int) $app['id']);
        $config = RemoteConfigService::clientPayload((int) $app['id']);
        $baseUrl = AppService::apiBaseUrl();
        $sdkVersion = AppService::currentSdkVersion();
        $markdown = IntegrationDocService::generate($app, $modules, $key, $baseUrl, $sdkVersion, $schemas, (array) $config['config']);
        AuditService::owner($this->ownerId($req), 'app.ai_instructions_generated', 'application', $app['app_id'], [
            'enabled_modules' => array_values(array_map(fn (array $m) => $m['key'], array_filter($modules, fn (array $m) => $m['enabled']))),
        ], $req->ipHash());
        if ($req->queryString('format') === 'markdown') {
            $response = Response::text($markdown, 200, 'text/markdown; charset=utf-8');
            if ($req->queryBool('download')) {
                $response->headers['Content-Disposition'] = 'attachment; filename="ARION-INTEGRATION-' . $app['app_id'] . '.md"';
            }
            return $response;
        }
        return Response::data([
            'app_id' => $app['app_id'],
            'name' => $app['name'],
            'package_name' => $app['package_name'],
            'base_url' => $baseUrl,
            'sdk_version' => $sdkVersion,
            'enabled_modules' => array_values(array_map(fn (array $m) => $m['key'], array_filter($modules, fn (array $m) => $m['enabled']))),
            'generated_at' => gmdate('c'),
            'markdown' => $markdown,
        ]);
    }

    public function purgeData(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $scopes = $req->input('scopes');
        $confirm = $req->input('confirm');
        if (!is_array($scopes)) {
            throw ApiException::validation(['scopes' => ['scopes must be an array.']]);
        }
        if (!is_string($confirm)) {
            throw ApiException::validation(['confirm' => ['Type the exact package name to confirm.']]);
        }
        $counts = AppService::purgeData($app, $scopes, $confirm, $this->ownerId($req), $req->ipHash());
        return Response::data(['deleted' => $counts]);
    }

    public function destroy(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $params['id']);
        $confirm = $req->input('confirm');
        if (!is_string($confirm)) {
            throw ApiException::validation(['confirm' => ['Type the exact package name to confirm deletion.']]);
        }
        AppService::delete($app, $confirm, $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }
}
