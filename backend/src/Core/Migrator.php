<?php

declare(strict_types=1);

namespace Arion\Core;

final class Migrator
{
    public static function migrationsDir(): string
    {
        return dirname(__DIR__, 2) . '/database/migrations';
    }

    private static function ensureTable(): void
    {
        Database::pdo()->exec(
            'CREATE TABLE IF NOT EXISTS schema_migrations (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                migration VARCHAR(190) NOT NULL,
                batch INT UNSIGNED NOT NULL,
                applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_schema_migrations (migration)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
        );
    }

    /** @return array<int,string> migrations applied in this run */
    public static function migrate(): array
    {
        self::ensureTable();
        $applied = array_column(Database::fetchAll('SELECT migration FROM schema_migrations'), 'migration');
        $files = glob(self::migrationsDir() . '/*.sql') ?: [];
        sort($files);
        $batch = (int) (Database::value('SELECT COALESCE(MAX(batch), 0) FROM schema_migrations') ?? 0) + 1;
        $ran = [];
        foreach ($files as $file) {
            $name = basename($file);
            if (in_array($name, $applied, true)) {
                continue;
            }
            $sql = (string) file_get_contents($file);
            $sql = preg_replace('/^\s*--.*$/m', '', $sql) ?? $sql;
            $statements = preg_split('/;\s*(?:\r?\n|$)/', $sql) ?: [];
            foreach ($statements as $statement) {
                $statement = trim($statement);
                if ($statement === '') {
                    continue;
                }
                Database::pdo()->exec($statement);
            }
            Database::execute('INSERT INTO schema_migrations (migration, batch) VALUES (?, ?)', [$name, $batch]);
            $ran[] = $name;
        }
        return $ran;
    }

    /** @return array<int,array<string,mixed>> */
    public static function status(): array
    {
        self::ensureTable();
        $applied = [];
        foreach (Database::fetchAll('SELECT migration, batch, applied_at FROM schema_migrations ORDER BY migration') as $row) {
            $applied[$row['migration']] = $row;
        }
        $files = glob(self::migrationsDir() . '/*.sql') ?: [];
        sort($files);
        $out = [];
        foreach ($files as $file) {
            $name = basename($file);
            $out[] = [
                'migration' => $name,
                'applied' => isset($applied[$name]),
                'batch' => isset($applied[$name]) ? (int) $applied[$name]['batch'] : null,
                'applied_at' => $applied[$name]['applied_at'] ?? null,
            ];
        }
        return $out;
    }
}
