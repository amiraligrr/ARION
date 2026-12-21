<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Env;
use Arion\Core\Settings;

final class BackupService
{
    public static function dir(): string
    {
        return rtrim((string) Env::get('ARION_BACKUP_PATH', dirname(__DIR__, 2) . '/storage/backups'), '/');
    }

    public static function ensureDir(): void
    {
        $dir = self::dir();
        if (!is_dir($dir) && !@mkdir($dir, 0770, true) && !is_dir($dir)) {
            throw ApiException::serviceUnavailable('Backup directory is not writable.', 'backup_storage_unavailable');
        }
    }

    public static function list(): array
    {
        $rows = Database::fetchAll('SELECT * FROM backups ORDER BY created_at DESC, id DESC LIMIT 100');
        return array_map(fn (array $r) => self::format($r), $rows);
    }

    public static function format(array $r): array
    {
        return [
            'id' => (int) $r['id'],
            'filename' => $r['filename'],
            'size_bytes' => (int) $r['size_bytes'],
            'status' => $r['status'],
            'trigger_type' => $r['trigger_type'],
            'message' => $r['message'],
            'created_at' => $r['created_at'],
            'download_url' => $r['status'] === 'completed' ? '/api/v1/backups/' . (int) $r['id'] . '/download' : null,
        ];
    }

    public static function find(int $id): array
    {
        $row = Database::fetch('SELECT * FROM backups WHERE id = ?', [$id]);
        if (!$row) {
            throw ApiException::notFound('Backup not found.', 'backup_not_found');
        }
        return $row;
    }

    public static function filePath(array $backup): string
    {
        $filename = basename((string) $backup['filename']);
        $path = self::dir() . '/' . $filename;
        if (!is_file($path)) {
            throw ApiException::notFound('Backup file is missing on disk.', 'backup_file_missing');
        }
        return $path;
    }

    public static function create(string $trigger = 'manual', ?int $ownerId = null): array
    {
        self::ensureDir();
        $running = Database::fetch(
            "SELECT id FROM backups WHERE status = 'running' AND created_at > (UTC_TIMESTAMP() - INTERVAL 30 MINUTE) LIMIT 1"
        );
        if ($running) {
            throw ApiException::conflict('Another backup is already running.', 'backup_running');
        }
        $filename = 'arion-' . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(3)) . '.sql.gz';
        $path = self::dir() . '/' . $filename;
        $id = Database::insert(
            'INSERT INTO backups (filename, size_bytes, status, trigger_type, created_by, created_at) VALUES (?, 0, "running", ?, ?, UTC_TIMESTAMP())',
            [$filename, $trigger, $ownerId]
        );
        $started = microtime(true);

        $host = (string) Env::get('DB_HOST', 'db');
        $port = Env::int('DB_PORT', 3306);
        $db = (string) Env::get('DB_NAME', 'arion');
        $user = (string) Env::get('DB_USER', 'arion');
        $password = (string) Env::get('DB_PASSWORD', '');

        $cmd = sprintf(
            'mysqldump --host=%s --port=%d --user=%s --single-transaction --quick --routines --triggers --no-tablespaces --default-character-set=utf8mb4 %s | gzip -c > %s',
            escapeshellarg($host),
            $port,
            escapeshellarg($user),
            escapeshellarg($db),
            escapeshellarg($path)
        );
        $descriptors = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
        $env = [
            'PATH' => (string) (getenv('PATH') ?: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'),
            'MYSQL_PWD' => $password,
            'HOME' => '/tmp',
        ];
        $proc = @proc_open(['/bin/sh', '-c', $cmd], $descriptors, $pipes, null, $env);
        $error = null;
        if (!is_resource($proc)) {
            $error = 'Unable to start mysqldump process.';
        } else {
            fclose($pipes[0]);
            $stdout = stream_get_contents($pipes[1]);
            $stderr = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            $code = proc_close($proc);
            if ($code !== 0) {
                $error = 'mysqldump exited with code ' . $code . ': ' . trim(substr((string) $stderr, 0, 400));
            } elseif (!is_file($path) || filesize($path) === 0) {
                $error = 'Backup file was not created or is empty.';
            }
        }

        // Portable fallback for shared hosts where mysqldump is unavailable or fails.
        $usedFallback = false;
        if ($error !== null) {
            $fallbackError = self::createPhpDump($path);
            if ($fallbackError === null) {
                $error = null;
                $usedFallback = true;
            } else {
                $error .= ' | PHP fallback failed: ' . $fallbackError;
            }
        }
        $durationMs = (int) round((microtime(true) - $started) * 1000);

        if ($error !== null) {
            if (is_file($path)) {
                @unlink($path);
            }
            Database::execute('UPDATE backups SET status = "failed", message = ? WHERE id = ?', [substr($error, 0, 500), $id]);
            self::recordJob('backup', 'error', substr($error, 0, 500), $durationMs);
            AuditService::log('system', $ownerId !== null ? (string) $ownerId : null, 'backup.failed', 'backup', (string) $id, ['trigger' => $trigger, 'error' => substr($error, 0, 200)]);
            NotificationService::create('backup', 'error', 'Database backup failed', 'The ' . $trigger . ' backup could not be completed.', '/owner/settings/?tab=backup', 'on_backup');
            throw new ApiException(500, 'backup_failed', 'Backup failed. Verify that mysqldump is available and database credentials are valid.');
        }

        $size = (int) filesize($path);
        if ($usedFallback) {
            $durationMs = (int) round((microtime(true) - $started) * 1000);
        }
        Database::execute('UPDATE backups SET status = "completed", size_bytes = ?, message = NULL WHERE id = ?', [$size, $id]);
        self::recordJob('backup', 'success', "Backup {$filename} completed ({$size} bytes).", $durationMs);
        AuditService::log($ownerId !== null ? 'owner' : 'system', $ownerId !== null ? (string) $ownerId : null, 'backup.completed', 'backup', (string) $id, ['trigger' => $trigger, 'filename' => $filename, 'size_bytes' => $size]);
        NotificationService::create('backup', 'success', 'Database backup completed', "{$filename} (" . self::formatBytes($size) . ') was created.', '/owner/settings/?tab=backup', 'on_backup');
        self::prune((int) Settings::get('backup.keep', 14));
        return self::format(self::find($id));
    }

    public static function recordJob(string $job, string $status, string $message, int $durationMs): void
    {
        Database::execute(
            'INSERT INTO job_runs (job_name, last_run_at, last_status, last_message, duration_ms, updated_at)
             VALUES (?, UTC_TIMESTAMP(), ?, ?, ?, UTC_TIMESTAMP())
             ON DUPLICATE KEY UPDATE last_run_at = UTC_TIMESTAMP(), last_status = VALUES(last_status), last_message = VALUES(last_message), duration_ms = VALUES(duration_ms), updated_at = UTC_TIMESTAMP()',
            [$job, $status, substr($message, 0, 500), $durationMs]
        );
    }

    /**
     * Pure-PHP SQL dump fallback (gzip via zlib). Returns null on success or an error string.
     */
    private static function createPhpDump(string $path): ?string
    {
        if (!function_exists('gzopen')) {
            return 'zlib extension is not available';
        }
        $gz = @gzopen($path, 'wb6');
        if ($gz === false) {
            return 'unable to open backup file for writing';
        }
        try {
            $pdo = Database::pdo();
            $dbName = (string) Env::get('DB_NAME', 'arion');
            gzwrite($gz, "-- ARION PHP fallback backup\n-- Database: {$dbName}\n-- Generated: " . gmdate('c') . "\n\n");
            gzwrite($gz, "SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n");
            $tables = $pdo->query('SHOW TABLES')->fetchAll(\PDO::FETCH_COLUMN);
            $creates = [];
            foreach ($tables as $table) {
                $safe = str_replace('`', '``', (string) $table);
                $create = $pdo->query("SHOW CREATE TABLE `{$safe}`")->fetch(\PDO::FETCH_NUM);
                $ddl = (string) ($create[1] ?? '');
                $creates[$table] = $ddl;
                gzwrite($gz, "DROP TABLE IF EXISTS `{$safe}`;\n{$ddl};\n\n");
            }
            foreach ($tables as $table) {
                $safe = str_replace('`', '``', (string) $table);
                $columns = $pdo->query("SHOW COLUMNS FROM `{$safe}`")->fetchAll(\PDO::FETCH_COLUMN);
                if ($columns === []) {
                    continue;
                }
                $colList = implode(', ', array_map(fn (string $c) => '`' . str_replace('`', '``', $c) . '`', $columns));
                $stmt = $pdo->query("SELECT * FROM `{$safe}`");
                $batch = [];
                while (($row = $stmt->fetch(\PDO::FETCH_ASSOC)) !== false) {
                    $values = [];
                    foreach ($row as $value) {
                        if ($value === null) {
                            $values[] = 'NULL';
                        } elseif (is_int($value) || is_float($value)) {
                            $values[] = (string) $value;
                        } else {
                            $values[] = $pdo->quote((string) $value);
                        }
                    }
                    $batch[] = '(' . implode(',', $values) . ')';
                    if (count($batch) >= 100) {
                        gzwrite($gz, "INSERT INTO `{$safe}` ({$colList}) VALUES\n" . implode(",\n", $batch) . ";\n");
                        $batch = [];
                    }
                }
                if ($batch !== []) {
                    gzwrite($gz, "INSERT INTO `{$safe}` ({$colList}) VALUES\n" . implode(",\n", $batch) . ";\n");
                }
                gzwrite($gz, "\n");
            }
            gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n");
            gzclose($gz);
            if (!is_file($path) || filesize($path) === 0) {
                return 'fallback dump produced an empty file';
            }
            return null;
        } catch (\Throwable $e) {
            @gzclose($gz);
            @unlink($path);
            return substr($e->getMessage(), 0, 200);
        }
    }

    public static function prune(int $keep): int
    {
        $keep = max(1, min(365, $keep));
        $rows = Database::fetchAll("SELECT id, filename FROM backups WHERE status = 'completed' ORDER BY created_at DESC, id DESC");
        $deleted = 0;
        foreach (array_slice($rows, $keep) as $row) {
            $file = self::dir() . '/' . basename((string) $row['filename']);
            if (is_file($file)) {
                @unlink($file);
            }
            Database::execute('DELETE FROM backups WHERE id = ?', [$row['id']]);
            $deleted++;
        }
        return $deleted;
    }

    /** Called by the worker: create a scheduled backup when due. */
    public static function scheduleIfDue(): ?array
    {
        $enabled = (bool) Settings::get('backup.enabled', false);
        if (!$enabled) {
            self::recordJob('backup', 'success', 'Scheduled backups are disabled.', 0);
            return null;
        }
        $time = (string) Settings::get('backup.time', '02:30');
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) {
            $time = '02:30';
        }
        $nowTime = gmdate('H:i');
        if ($nowTime < $time) {
            return null;
        }
        $todayBackup = Database::fetch(
            "SELECT id, status FROM backups WHERE trigger_type = 'scheduled' AND DATE(created_at) = UTC_DATE() ORDER BY id DESC LIMIT 1"
        );
        if ($todayBackup) {
            return null;
        }
        return self::create('scheduled', null);
    }

    public static function directorySize(string $dir): int
    {
        if (!is_dir($dir)) {
            return 0;
        }
        $size = 0;
        try {
            $iterator = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS));
            foreach ($iterator as $file) {
                if ($file->isFile()) {
                    $size += (int) $file->getSize();
                }
            }
        } catch (\Throwable) {
            return $size;
        }
        return $size;
    }

    public static function formatBytes(int $bytes): string
    {
        if ($bytes < 1024) {
            return $bytes . ' B';
        }
        $units = ['KB', 'MB', 'GB', 'TB'];
        $value = $bytes / 1024;
        $i = 0;
        while ($value >= 1024 && $i < count($units) - 1) {
            $value /= 1024;
            $i++;
        }
        return round($value, 1) . ' ' . $units[$i];
    }
}
