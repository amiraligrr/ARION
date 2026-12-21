<?php

declare(strict_types=1);

/**
 * ARION backend bootstrap — PSR-4 autoloader, environment and error configuration.
 * No Composer dependencies are required; the backend runs on any PHP 8.3+ host.
 */

$backendRoot = dirname(__DIR__);
$envFile = getenv('ARION_ENV_FILE') ?: ($backendRoot . '/.env');
require_once $backendRoot . '/src/Core/Env.php';
\Arion\Core\Env::boot((string) $envFile);

spl_autoload_register(static function (string $class): void {
    $prefix = 'Arion\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = substr($class, strlen($prefix));
    $path = __DIR__ . '/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($path)) {
        require $path;
    }
});

date_default_timezone_set('UTC');
if (function_exists('mb_internal_encoding')) {
    mb_internal_encoding('UTF-8');
}

$debug = \Arion\Core\Env::bool('ARION_DEBUG', false);
error_reporting(E_ALL);
ini_set('display_errors', $debug ? '1' : '0');
ini_set('log_errors', '1');

if (PHP_SAPI !== 'cli') {
    ini_set('session.use_cookies', '0');
}
