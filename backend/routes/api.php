<?php

declare(strict_types=1);

use Arion\Controllers\AdsController;
use Arion\Controllers\AnalyticsController;
use Arion\Controllers\AppController;
use Arion\Controllers\AuthController;
use Arion\Controllers\CatalogController;
use Arion\Controllers\ConfigController;
use Arion\Controllers\DashboardController;
use Arion\Controllers\HealthController;
use Arion\Controllers\RecordController;
use Arion\Controllers\SchemaController;
use Arion\Controllers\SdkController;
use Arion\Core\Middleware;
use Arion\Core\Router;

return static function (Router $router): void {
    $owner = [Middleware::owner()];
    $client = [Middleware::client()];

    // ---------------------------------------------------------------------
    // Public endpoints
    // ---------------------------------------------------------------------
    $router->post('/auth/login', [AuthController::class, 'login'], [Middleware::loginThrottle()], 'auth');
    $router->get('/health', [HealthController::class, 'health'], [], 'health');
    $router->get('/openapi.yaml', [HealthController::class, 'openapi'], [], 'docs');
    $router->get('/cron/run', [DashboardController::class, 'cronRun'], [], 'system');
    $router->get('/apps/{id}/icon', [AppController::class, 'icon'], [], 'apps');

    // ---------------------------------------------------------------------
    // Owner authentication & profile
    // ---------------------------------------------------------------------
    $router->get('/auth/me', [AuthController::class, 'me'], $owner, 'auth');
    $router->post('/auth/logout', [AuthController::class, 'logout'], $owner, 'auth');
    $router->post('/auth/change-password', [AuthController::class, 'changePassword'], $owner, 'auth');
    $router->get('/auth/sessions', [AuthController::class, 'sessions'], $owner, 'auth');
    $router->delete('/auth/sessions/{id}', [AuthController::class, 'revokeSession'], $owner, 'auth');
    $router->put('/auth/profile', [AuthController::class, 'updateProfile'], $owner, 'auth');

    // ---------------------------------------------------------------------
    // Overview, search, notifications, docs
    // ---------------------------------------------------------------------
    $router->get('/dashboard/overview', [DashboardController::class, 'overview'], $owner, 'analytics');
    $router->get('/search', [DashboardController::class, 'search'], $owner, 'system');
    $router->get('/notifications', [DashboardController::class, 'notifications'], $owner, 'system');
    $router->post('/notifications/read-all', [DashboardController::class, 'readAllNotifications'], $owner, 'system');
    $router->post('/notifications/{id}/read', [DashboardController::class, 'readNotification'], $owner, 'system');
    $router->get('/docs', [DashboardController::class, 'docsList'], $owner, 'docs');
    $router->get('/docs/{slug}', [DashboardController::class, 'docsShow'], $owner, 'docs');

    // ---------------------------------------------------------------------
    // Applications
    // ---------------------------------------------------------------------
    $router->get('/apps', [AppController::class, 'index'], $owner, 'apps');
    $router->post('/apps', [AppController::class, 'store'], $owner, 'apps');
    $router->get('/apps/{id}', [AppController::class, 'show'], $owner, 'apps');
    $router->patch('/apps/{id}', [AppController::class, 'update'], $owner, 'apps');
    $router->delete('/apps/{id}', [AppController::class, 'destroy'], $owner, 'apps');
    $router->post('/apps/{id}/status', [AppController::class, 'status'], $owner, 'apps');
    $router->post('/apps/{id}/regenerate-key', [AppController::class, 'regenerateKey'], $owner, 'apps');
    $router->get('/apps/{id}/key', [AppController::class, 'revealKey'], $owner, 'apps');
    $router->get('/apps/{id}/modules', [AppController::class, 'getModules'], $owner, 'apps');
    $router->put('/apps/{id}/modules', [AppController::class, 'setModules'], $owner, 'apps');
    $router->get('/apps/{id}/ai-instructions', [AppController::class, 'aiInstructions'], $owner, 'apps');
    $router->post('/apps/{id}/purge', [AppController::class, 'purgeData'], $owner, 'apps');

    // ---------------------------------------------------------------------
    // Analytics, events, users & sessions
    // ---------------------------------------------------------------------
    $router->get('/analytics/overview', [AnalyticsController::class, 'overview'], $owner, 'analytics');
    $router->get('/analytics/versions', [AnalyticsController::class, 'versions'], $owner, 'analytics');
    $router->get('/events', [AnalyticsController::class, 'events'], $owner, 'analytics');
    $router->get('/events/{id}', [AnalyticsController::class, 'eventShow'], $owner, 'analytics');
    $router->get('/users', [AnalyticsController::class, 'users'], $owner, 'users');
    $router->get('/users/{id}', [AnalyticsController::class, 'userShow'], $owner, 'users');
    $router->get('/sessions', [AnalyticsController::class, 'sessions'], $owner, 'sessions');
    $router->get('/sessions/{id}', [AnalyticsController::class, 'sessionShow'], $owner, 'sessions');

    // ---------------------------------------------------------------------
    // Dynamic data: schemas & records
    // ---------------------------------------------------------------------
    $router->get('/schemas', [SchemaController::class, 'index'], $owner, 'schemas');
    $router->post('/schemas', [SchemaController::class, 'store'], $owner, 'schemas');
    $router->get('/schemas/{id}', [SchemaController::class, 'show'], $owner, 'schemas');
    $router->put('/schemas/{id}', [SchemaController::class, 'update'], $owner, 'schemas');
    $router->delete('/schemas/{id}', [SchemaController::class, 'destroy'], $owner, 'schemas');
    $router->get('/schemas/{id}/docs', [SchemaController::class, 'docs'], $owner, 'schemas');
    $router->get('/schemas/{id}/stats', [SchemaController::class, 'stats'], $owner, 'schemas');

    $router->get('/records', [RecordController::class, 'index'], $owner, 'records');
    $router->post('/records', [RecordController::class, 'store'], $owner, 'records');
    $router->get('/records/export', [RecordController::class, 'export'], $owner, 'records');
    $router->get('/records/stats', [RecordController::class, 'stats'], $owner, 'records');
    $router->get('/records/{id}', [RecordController::class, 'show'], $owner, 'records');
    $router->patch('/records/{id}', [RecordController::class, 'update'], $owner, 'records');
    $router->delete('/records/{id}', [RecordController::class, 'destroy'], $owner, 'records');

    // ---------------------------------------------------------------------
    // Internal ads
    // ---------------------------------------------------------------------
    $router->get('/ads/campaigns', [AdsController::class, 'index'], $owner, 'ads');
    $router->post('/ads/campaigns', [AdsController::class, 'store'], $owner, 'ads');
    $router->get('/ads/campaigns/{id}', [AdsController::class, 'show'], $owner, 'ads');
    $router->patch('/ads/campaigns/{id}', [AdsController::class, 'update'], $owner, 'ads');
    $router->post('/ads/campaigns/{id}/toggle', [AdsController::class, 'toggle'], $owner, 'ads');
    $router->delete('/ads/campaigns/{id}', [AdsController::class, 'destroy'], $owner, 'ads');
    $router->get('/ads/performance', [AdsController::class, 'performance'], $owner, 'ads');
    $router->get('/ads/placements', [AdsController::class, 'placements'], $owner, 'ads');

    // ---------------------------------------------------------------------
    // Our Apps catalog
    // ---------------------------------------------------------------------
    $router->get('/our-apps', [CatalogController::class, 'index'], $owner, 'our_apps');
    $router->put('/our-apps/order', [CatalogController::class, 'reorder'], $owner, 'our_apps');
    $router->patch('/our-apps/{id}', [CatalogController::class, 'update'], $owner, 'our_apps');

    // ---------------------------------------------------------------------
    // Remote Config
    // ---------------------------------------------------------------------
    $router->get('/config', [ConfigController::class, 'index'], $owner, 'config');
    $router->get('/config/{app_id}/history', [ConfigController::class, 'history'], $owner, 'config');
    $router->put('/config/{app_id}/{key}', [ConfigController::class, 'set'], $owner, 'config');
    $router->delete('/config/{app_id}/{key}', [ConfigController::class, 'destroy'], $owner, 'config');

    // ---------------------------------------------------------------------
    // Security & system operations
    // ---------------------------------------------------------------------
    $router->get('/system/health', [DashboardController::class, 'systemHealth'], $owner, 'system');
    $router->get('/system/api-logs', [DashboardController::class, 'apiLogs'], $owner, 'system');
    $router->get('/security/audit-logs', [DashboardController::class, 'auditLogs'], $owner, 'security');
    $router->get('/security/errors', [DashboardController::class, 'errorReports'], $owner, 'security');
    $router->patch('/security/errors/{id}', [DashboardController::class, 'updateErrorReport'], $owner, 'security');
    $router->get('/settings', [DashboardController::class, 'getSettings'], $owner, 'settings');
    $router->put('/settings', [DashboardController::class, 'updateSettings'], $owner, 'settings');
    $router->get('/backups', [DashboardController::class, 'backups'], $owner, 'settings');
    $router->post('/backups', [DashboardController::class, 'createBackup'], $owner, 'settings');
    $router->get('/backups/{id}/download', [DashboardController::class, 'downloadBackup'], $owner, 'settings');
    $router->delete('/backups/{id}', [DashboardController::class, 'deleteBackup'], $owner, 'settings');

    // ---------------------------------------------------------------------
    // Android SDK client API (public client key; strictly app-scoped)
    // ---------------------------------------------------------------------
    $router->post('/sdk/connect', [SdkController::class, 'connect'], $client, 'sdk');
    $router->post('/sdk/events', [SdkController::class, 'events'], $client, 'sdk');
    $router->post('/sdk/identify', [SdkController::class, 'identify'], $client, 'sdk');
    $router->get('/sdk/schemas', [SdkController::class, 'schemas'], $client, 'sdk');
    $router->post('/sdk/records', [SdkController::class, 'records'], $client, 'sdk');
    $router->get('/sdk/our-apps', [SdkController::class, 'ourApps'], $client, 'sdk');
    $router->get('/sdk/ads', [SdkController::class, 'ads'], $client, 'sdk');
    $router->post('/sdk/ads/impression', [SdkController::class, 'impression'], $client, 'sdk');
    $router->post('/sdk/ads/click', [SdkController::class, 'click'], $client, 'sdk');
    $router->get('/sdk/config', [SdkController::class, 'config'], $client, 'sdk');
    $router->post('/sdk/errors', [SdkController::class, 'errors'], $client, 'sdk');
};
