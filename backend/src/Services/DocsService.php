<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Env;

final class DocsService
{
    /** Documentation catalog (slug => metadata + filename). */
    public const CATALOG = [
        ['slug' => 'ai-implementation', 'title' => 'AI Implementation Guide', 'file' => 'AI_IMPLEMENTATION.md', 'category' => 'AI Integration', 'description' => 'How an AI coding agent integrates ARION into an existing Android application.'],
        ['slug' => 'integration-rules', 'title' => 'Integration Guide & Strict Rulebook', 'file' => 'INTEGRATION_RULES.md', 'category' => 'AI Integration', 'description' => 'Canonical strict rulebook for every ARION-connected app, including own-server apps, Login with ARION, bans, branding and AppFactory.'],
        ['slug' => 'getting-started', 'title' => 'Getting Started', 'file' => 'getting-started.md', 'category' => 'Basics', 'description' => 'Install ARION locally or in production and connect your first app.'],
        ['slug' => 'android-sdk-setup', 'title' => 'Android SDK Setup', 'file' => 'android-sdk-setup.md', 'category' => 'Android SDK', 'description' => 'Gradle integration, initialization, modules and offline behaviour.'],
        ['slug' => 'authentication', 'title' => 'Authentication', 'file' => 'authentication.md', 'category' => 'Security', 'description' => 'Owner sessions, CSRF protection and public client key authentication.'],
        ['slug' => 'analytics', 'title' => 'Analytics', 'file' => 'analytics.md', 'category' => 'Modules', 'description' => 'Metrics, retention, filters and how events are aggregated.'],
        ['slug' => 'event-tracking', 'title' => 'Event Tracking', 'file' => 'event-tracking.md', 'category' => 'Modules', 'description' => 'Standard events, custom events, batching, idempotency and offline delivery.'],
        ['slug' => 'dynamic-records', 'title' => 'Dynamic Records', 'file' => 'dynamic-records.md', 'category' => 'Modules', 'description' => 'Schema-validated record ingestion, indexing, filtering and export.'],
        ['slug' => 'schema-management', 'title' => 'Schema Management', 'file' => 'schema-management.md', 'category' => 'Modules', 'description' => 'Field types, validation rules, defaults, compatibility and retention.'],
        ['slug' => 'users-and-sessions', 'title' => 'Users & Sessions', 'file' => 'users-and-sessions.md', 'category' => 'Modules', 'description' => 'Anonymous installation identity, app-scoped user ids and session semantics.'],
        ['slug' => 'our-apps', 'title' => 'Our Apps', 'file' => 'our-apps.md', 'category' => 'Modules', 'description' => 'The official catalog of applications covered by ARION.'],
        ['slug' => 'internal-ads', 'title' => 'Internal Ads', 'file' => 'internal-ads.md', 'category' => 'Modules', 'description' => 'Private cross-promotion campaigns, targeting, caps and Tapsell separation.'],
        ['slug' => 'remote-config', 'title' => 'Remote Config', 'file' => 'remote-config.md', 'category' => 'Modules', 'description' => 'Feature flags, maintenance mode, caching and configuration history.'],
        ['slug' => 'branding', 'title' => 'Branding', 'file' => 'branding.md', 'category' => 'Brand', 'description' => 'Mandatory ARION branding wording and ARIONBrandingView variants.'],
        ['slug' => 'error-codes', 'title' => 'Error Codes', 'file' => 'error-codes.md', 'category' => 'Reference', 'description' => 'Every API error code, HTTP status and remediation.'],
        ['slug' => 'api-reference', 'title' => 'API Reference', 'file' => 'api-reference.md', 'category' => 'Reference', 'description' => 'Versioned REST API overview (see openapi.yaml for the full contract).'],
        ['slug' => 'kotlin-examples', 'title' => 'Kotlin Examples', 'file' => 'kotlin-examples.md', 'category' => 'Android SDK', 'description' => 'Copy-paste Kotlin recipes for every ARION module.'],
        ['slug' => 'java-examples', 'title' => 'Java Examples', 'file' => 'java-examples.md', 'category' => 'Android SDK', 'description' => 'Java integration examples and interop notes.'],
        ['slug' => 'sample-android-project', 'title' => 'Sample Android Project', 'file' => 'sample-android-project.md', 'category' => 'Android SDK', 'description' => 'Walkthrough of the bundled sample application.'],
        ['slug' => 'troubleshooting', 'title' => 'Troubleshooting', 'file' => 'troubleshooting.md', 'category' => 'Guides', 'description' => 'Common integration and deployment problems and fixes.'],
        ['slug' => 'security-guidelines', 'title' => 'Security Guidelines', 'file' => 'security-guidelines.md', 'category' => 'Security', 'description' => 'Authentication boundaries, isolation guarantees, privacy and hardening.'],
        ['slug' => 'metrics-definitions', 'title' => 'Metric Definitions', 'file' => 'metrics-definitions.md', 'category' => 'Reference', 'description' => 'Exact definitions for every analytics metric.'],
        ['slug' => 'database', 'title' => 'Database Design', 'file' => 'database.md', 'category' => 'Reference', 'description' => 'Schema, relationships, indexes, isolation and migrations.'],
        ['slug' => 'deployment', 'title' => 'Deployment', 'file' => 'deployment.md', 'category' => 'Operations', 'description' => 'Docker Compose deployment, environment variables and hardening.'],
        ['slug' => 'backup-recovery', 'title' => 'Backup & Recovery', 'file' => 'backup-recovery.md', 'category' => 'Operations', 'description' => 'Database backup automation, retention and restore procedure.'],
        ['slug' => 'testing', 'title' => 'Testing', 'file' => 'testing.md', 'category' => 'Operations', 'description' => 'Automated backend, SDK and end-to-end test coverage.'],
        ['slug' => 'identity-and-sso', 'title' => 'Identity & Login with ARION', 'file' => 'IDENTITY_AND_SSO.md', 'category' => 'Identity', 'description' => 'ARION accounts, OTP/MeliPayamak, OAuth 2.0/OIDC PKCE, consents, scopes, claims and token lifecycle.'],
        ['slug' => 'sdk-documentation', 'title' => 'Android SDK Documentation', 'file' => 'SDK_DOCUMENTATION.md', 'category' => 'Android SDK', 'description' => 'Complete ARION Android SDK reference including core modules and ARIONIdentity.'],
        ['slug' => 'architecture', 'title' => 'Architecture', 'file' => 'ARCHITECTURE.md', 'category' => 'Reference', 'description' => 'System architecture, components, request flows, data model and deployment topology.'],
        ['slug' => 'security', 'title' => 'Security', 'file' => 'SECURITY.md', 'category' => 'Security', 'description' => 'Threat model, authentication domains, OAuth/OTP hardening, privacy and operational security.'],
    ];

    public static function docsDir(): string
    {
        $dir = trim((string) Env::get('ARION_DOCS_PATH', ''));
        if ($dir === '') {
            return dirname(__DIR__, 3) . '/docs';
        }
        if (!str_starts_with($dir, '/')) {
            // Relative paths are resolved from the backend root (shared-hosting layout: backend/docs).
            return dirname(__DIR__, 2) . '/' . trim($dir, '/');
        }
        return rtrim($dir, '/');
    }

    public static function list(): array
    {
        $dir = self::docsDir();
        return array_map(fn (array $d) => [
            'slug' => $d['slug'],
            'title' => $d['title'],
            'category' => $d['category'],
            'description' => $d['description'],
            'available' => is_file($dir . '/' . $d['file']),
        ], self::CATALOG);
    }

    public static function get(string $slug): array
    {
        foreach (self::CATALOG as $doc) {
            if ($doc['slug'] === $slug) {
                $path = self::docsDir() . '/' . $doc['file'];
                if (!is_file($path)) {
                    throw ApiException::notFound('Documentation file is missing.', 'doc_not_found');
                }
                $meta = $doc;
                unset($meta['file']);
                $meta['content'] = (string) file_get_contents($path);
                $meta['updated_at'] = gmdate('c', (int) filemtime($path));
                return $meta;
            }
        }
        throw ApiException::notFound('Documentation page not found.', 'doc_not_found');
    }

    public static function openapi(): string
    {
        $path = self::docsDir() . '/openapi.yaml';
        if (!is_file($path)) {
            throw ApiException::notFound('OpenAPI specification not found.', 'openapi_not_found');
        }
        return (string) file_get_contents($path);
    }
}
