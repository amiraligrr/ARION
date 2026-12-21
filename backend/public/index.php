<?php

declare(strict_types=1);

/**
 * ARION API front controller.
 * Handles every request under /api/v1/* (Apache rewrite or PHP built-in server router).
 */

$bootstrapCandidates = [
    dirname(__DIR__) . '/src/bootstrap.php',          // backend/public/index.php layout (local / Docker)
    dirname(__DIR__) . '/backend/src/bootstrap.php',  // shared hosting layout: /api/index.php + /backend/src
];
$bootstrapped = false;
foreach ($bootstrapCandidates as $candidate) {
    if (is_file($candidate)) {
        require_once $candidate;
        $bootstrapped = true;
        break;
    }
}
if (!$bootstrapped) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => ['code' => 'bootstrap_failed', 'message' => 'ARION backend bootstrap not found.']]);
    exit;
}

use Arion\Core\App;
use Arion\Core\Request;
use Arion\Core\Response;

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$uriPath = parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/';

// Normalise duplicated slashes.
$uriPath = preg_replace('#/+#', '/', $uriPath) ?: '/';
$base = '/api/v1';

// Root OIDC discovery alias: the site-root .htaccess rewrites /.well-known/openid-configuration
// to the API front controller while Apache keeps the original REQUEST_URI.
if ($uriPath === '/.well-known/openid-configuration') {
    $uriPath = $base . '/.well-known/openid-configuration';
}

if ($uriPath === $base || str_starts_with($uriPath, $base . '/')) {
    $stripped = substr($uriPath, strlen($base));
    $_SERVER['REQUEST_URI'] = ($stripped === '' || $stripped === false ? '/' : $stripped);
    $request = new Request();
    try {
        $app = App::build();
        $response = $app->handle($request);
    } catch (\Throwable $e) {
        error_log('[arion] bootstrap error: ' . $e->getMessage());
        $response = Response::error(503, 'service_unavailable', 'ARION service is temporarily unavailable.');
    }
    $response->send($request);
    exit;
}

// Anything outside /api/v1 (should normally be served statically by Apache).
if ($uriPath === '/api' || $uriPath === '/api/' || str_starts_with($uriPath, '/api/')) {
    $request = new Request();
    $response = Response::error(404, 'not_found', 'Endpoint not found. API base path is /api/v1.');
    $response->send($request);
    exit;
}

http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['error' => ['code' => 'not_found', 'message' => 'Not found.']]);
