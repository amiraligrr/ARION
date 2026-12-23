<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;

final class RecordService
{
    /**
     * Validate record data against a schema row.
     * @return array<string,mixed> normalised data
     */
    public static function validateData(array $schema, mixed $data): array
    {
        if (!is_array($data)) {
            throw new ApiException(422, 'record_validation_failed', 'Record does not match its schema.', [
                'fields' => ['data' => ['Data must be a JSON object.']],
            ]);
        }
        if ($data !== [] && array_is_list($data)) {
            throw new ApiException(422, 'record_validation_failed', 'Record does not match its schema.', [
                'fields' => ['data' => ['Data must be a JSON object keyed by field name.']],
            ]);
        }
        $fields = is_array($schema['fields']) ? $schema['fields'] : (json_decode((string) $schema['fields'], true) ?? []);
        $fieldMap = [];
        foreach ($fields as $field) {
            $fieldMap[$field['name']] = $field;
        }
        $errors = [];
        foreach (array_keys($data) as $key) {
            if (!isset($fieldMap[$key])) {
                $errors[$key][] = 'Unknown field.';
            }
        }
        $normalized = [];
        foreach ($fields as $field) {
            $name = $field['name'];
            if (!array_key_exists($name, $data) || $data[$name] === null) {
                if (array_key_exists('default', $field) && $field['default'] !== null) {
                    $normalized[$name] = $field['default'];
                } elseif (!empty($field['required'])) {
                    $errors[$name][] = 'This field is required.';
                }
                continue;
            }
            if (isset($errors[$name])) {
                continue;
            }
            $check = SchemaService::checkValue($field, $data[$name]);
            if (!$check['ok']) {
                $errors[$name][] = $check['error'];
            } else {
                $normalized[$name] = $check['value'];
            }
        }
        if ($errors !== []) {
            throw new ApiException(422, 'record_validation_failed', 'Record does not match its schema.', ['fields' => $errors]);
        }
        return $normalized;
    }

    public static function decodeSchemaRow(array $schemaRow): array
    {
        if (is_string($schemaRow['fields'] ?? null)) {
            $schemaRow['fields'] = json_decode($schemaRow['fields'], true) ?? [];
        }
        return $schemaRow;
    }

    public static function resolveInstallation(array $app, ?string $installationUid): ?array
    {
        if ($installationUid === null || $installationUid === '') {
            return null;
        }
        if (!preg_match('/^[A-Za-z0-9._:-]{6,80}$/', $installationUid)) {
            throw ApiException::validation(['installation_id' => ['installation_id has an invalid format.']]);
        }
        $row = Database::fetch(
            'SELECT * FROM installations WHERE application_id = ? AND installation_uid = ?',
            [$app['id'], $installationUid]
        );
        if ($row) {
            return $row;
        }
        $id = Database::insert(
            'INSERT INTO installations (application_id, installation_uid, first_seen_at, last_seen_at, platform, created_at, updated_at)
             VALUES (?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), "android", UTC_TIMESTAMP(), UTC_TIMESTAMP())',
            [$app['id'], $installationUid]
        );
        return Database::fetch('SELECT * FROM installations WHERE id = ?', [$id]);
    }

    private static function insertWithIndexes(
        array $app,
        array $schema,
        array $normalized,
        ?int $installationId,
        ?string $externalUserId,
    ): array {
        $schema = self::decodeSchemaRow($schema);
        return Database::transaction(function () use ($app, $schema, $normalized, $installationId, $externalUserId): array {
            $recordId = Database::insert(
                'INSERT INTO dynamic_records (application_id, schema_id, schema_name, installation_id, external_user_id, data, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))',
                [
                    $app['id'],
                    $schema['id'],
                    $schema['name'],
                    $installationId,
                    $externalUserId !== null ? mb_substr($externalUserId, 0, 128) : null,
                    json_encode($normalized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                ]
            );
            self::insertIndexes($schema, $recordId, $normalized);
            $row = Database::fetch('SELECT created_at FROM dynamic_records WHERE id = ?', [$recordId]);
            return ['id' => $recordId, 'schema' => $schema['name'], 'created_at' => $row['created_at'] ?? null];
        });
    }

    private static function insertIndexes(array $schema, int $recordId, array $data): void
    {
        $schema = self::decodeSchemaRow($schema);
        $appDbId = (int) $schema['application_id'];
        foreach ($schema['fields'] as $field) {
            if (empty($field['indexed']) || !array_key_exists($field['name'], $data)) {
                continue;
            }
            $value = $data[$field['name']];
            $string = null;
            $number = null;
            $bool = null;
            $date = null;
            switch ($field['type']) {
                case 'string':
                case 'enum':
                    $string = mb_substr((string) $value, 0, 255);
                    break;
                case 'integer':
                case 'decimal':
                    $number = (float) $value;
                    break;
                case 'boolean':
                    $bool = $value ? 1 : 0;
                    break;
                case 'date':
                    $date = $value . ' 00:00:00';
                    break;
                case 'datetime':
                    $dt = new \DateTimeImmutable((string) $value);
                    $date = $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                    break;
                default:
                    continue 2;
            }
            Database::execute(
                'INSERT INTO dynamic_record_indexes (application_id, schema_id, record_id, field_name, string_value, number_value, bool_value, date_value)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [$appDbId, $schema['id'], $recordId, $field['name'], $string, $number, $bool, $date]
            );
        }
    }

    /** Client ingestion: called from SDK endpoint after module check. */
    public static function createFromClient(array $app, array $input): array
    {
        $schemaName = $input['schema'] ?? null;
        if (!is_string($schemaName) || $schemaName === '') {
            throw ApiException::validation(['schema' => ['The schema field is required.']]);
        }
        $schemaRow = SchemaService::findByAppAndName((int) $app['id'], $schemaName);
        if (!$schemaRow) {
            throw ApiException::notFound("Record schema \"{$schemaName}\" does not exist for this application.", 'schema_not_found');
        }
        if (!(bool) $schemaRow['enabled']) {
            throw new ApiException(403, 'schema_disabled', "Record schema \"{$schemaName}\" is disabled.");
        }
        $layout = self::decodeSchemaRow($schemaRow);
        $normalized = self::validateData($layout, $input['data'] ?? null);

        $installation = null;
        $installationUid = $input['installation_id'] ?? null;
        if ($installationUid !== null && $installationUid !== '') {
            if (!is_string($installationUid)) {
                throw ApiException::validation(['installation_id' => ['installation_id must be a string.']]);
            }
            $installation = self::resolveInstallation($app, $installationUid);
        }
        $externalUserId = $installation['external_user_id'] ?? null;
        if ($externalUserId === null && isset($input['external_user_id']) && is_string($input['external_user_id'])) {
            // Attribution only — never treated as authentication proof.
            $candidate = trim($input['external_user_id']);
            if ($candidate !== '' && mb_strlen($candidate) <= 128) {
                $externalUserId = $candidate;
            }
        }
        return self::insertWithIndexes($app, $layout, $normalized, $installation ? (int) $installation['id'] : null, $externalUserId);
    }

    public static function createAdmin(array $app, int $schemaId, mixed $data, int $ownerId, ?string $ipHash = null): array
    {
        $schemaRow = Database::fetch('SELECT * FROM record_schemas WHERE id = ? AND application_id = ?', [$schemaId, $app['id']]);
        if (!$schemaRow) {
            throw ApiException::notFound('Record schema not found for this application.', 'schema_not_found');
        }
        $layout = self::decodeSchemaRow($schemaRow);
        $normalized = self::validateData($layout, $data);
        $result = self::insertWithIndexes($app, $layout, $normalized, null, null);
        AuditService::owner($ownerId, 'record.created', 'dynamic_record', (string) $result['id'], ['application_id' => $app['app_id'], 'schema' => $layout['name']], $ipHash);
        return self::find($result['id']);
    }

    /** @return array<string,mixed> */
    private static function formatUserRecord(array $row): array
    {
        $application = [
            'app_id' => $row['app_id'] ?? null,
            'name' => $row['app_name'] ?? null,
            'icon_url' => AppService::iconUrl(['app_id' => $row['app_id'] ?? null, 'icon_path' => $row['app_icon_path'] ?? null]),
        ];
        return [
            'id' => (int) $row['id'],
            'schema_name' => $row['schema_name'],
            'application' => $application,
            'app_id' => $row['app_id'] ?? null,
            'app_name' => $row['app_name'] ?? null,
            'app_icon_url' => $application['icon_url'],
            'data' => json_decode((string) $row['data'], true),
            'created_at' => $row['created_at'],
        ];
    }

    /**
     * Record history for a single ARION end user, scoped by linked installations only.
     * @param array<string,mixed> $filters
     * @return array{items:array<int,array<string,mixed>>,total:int,page:int,per_page:int}
     */
    public static function userRecords(array $user, array $filters = []): array
    {
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $joins = 'FROM dynamic_records r
                  JOIN installations i ON i.id = r.installation_id
                  JOIN applications a ON a.id = r.application_id';
        $where = ['i.arion_user_id = ?'];
        $params = [(int) $user['id']];
        if (!empty($filters['app_id'])) {
            $app = AppService::findRaw((string) $filters['app_id']);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'r.application_id = ?';
            $params[] = $app['id'];
        }
        if (!empty($filters['schema'])) {
            $where[] = 'r.schema_name = ?';
            $params[] = (string) $filters['schema'];
        }
        if (!empty($filters['from'])) {
            $where[] = 'r.created_at >= ?';
            $params[] = self::parseDate((string) $filters['from'], 'from') . ' 00:00:00';
        }
        if (!empty($filters['to'])) {
            $where[] = 'r.created_at < DATE_ADD(?, INTERVAL 1 DAY)';
            $params[] = self::parseDate((string) $filters['to'], 'to') . ' 00:00:00';
        }
        $whereSql = implode(' AND ', $where);
        $total = (int) Database::value("SELECT COUNT(*) {$joins} WHERE {$whereSql}", $params);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT r.*, a.app_id, a.name AS app_name, a.icon_path AS app_icon_path
             {$joins}
             WHERE {$whereSql}
             ORDER BY r.created_at DESC, r.id DESC
             LIMIT {$perPage} OFFSET {$offset}",
            $params
        );
        return [
            'items' => array_map(fn (array $r) => self::formatUserRecord($r), $rows),
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
        ];
    }

    /** @return array<int,array<string,mixed>> */
    public static function recentForUser(int $userId, ?string $fromDt = null, ?string $toEx = null, int $limit = 25): array
    {
        $where = ['i.arion_user_id = ?'];
        $params = [$userId];
        if ($fromDt !== null) {
            $where[] = 'r.created_at >= ?';
            $params[] = $fromDt;
        }
        if ($toEx !== null) {
            $where[] = 'r.created_at < ?';
            $params[] = $toEx;
        }
        $limit = max(1, min(100, $limit));
        $rows = Database::fetchAll(
            'SELECT r.*, a.app_id, a.name AS app_name, a.icon_path AS app_icon_path
             FROM dynamic_records r
             JOIN installations i ON i.id = r.installation_id
             JOIN applications a ON a.id = r.application_id
             WHERE ' . implode(' AND ', $where) . "
             ORDER BY r.created_at DESC, r.id DESC LIMIT {$limit}",
            $params
        );
        return array_map(fn (array $r) => self::formatUserRecord($r), $rows);
    }

    public static function countForUser(int $userId, ?string $fromDt = null, ?string $toEx = null): int
    {
        $where = ['i.arion_user_id = ?'];
        $params = [$userId];
        if ($fromDt !== null) {
            $where[] = 'r.created_at >= ?';
            $params[] = $fromDt;
        }
        if ($toEx !== null) {
            $where[] = 'r.created_at < ?';
            $params[] = $toEx;
        }
        return (int) Database::value(
            'SELECT COUNT(*) FROM dynamic_records r JOIN installations i ON i.id = r.installation_id WHERE ' . implode(' AND ', $where),
            $params
        );
    }

    private static function format(array $row): array
    {
        return [
            'id' => (int) $row['id'],
            'application_id' => (int) $row['application_id'],
            'app_id' => $row['app_id'] ?? null,
            'app_name' => $row['app_name'] ?? null,
            'schema_id' => (int) $row['schema_id'],
            'schema_name' => $row['schema_name'],
            'installation_id' => $row['installation_id'] !== null ? (int) $row['installation_id'] : null,
            'installation_uid' => $row['installation_uid'] ?? null,
            'external_user_id' => $row['external_user_id'],
            'data' => json_decode((string) $row['data'], true),
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
        ];
    }

    public static function find(int $id): array
    {
        $row = Database::fetch(
            'SELECT r.*, a.app_id, a.name AS app_name, i.installation_uid
             FROM dynamic_records r
             JOIN applications a ON a.id = r.application_id
             LEFT JOIN installations i ON i.id = r.installation_id
             WHERE r.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('Record not found.', 'record_not_found');
        }
        return self::format($row);
    }

    /**
     * Build the shared WHERE clause for list/export/count queries.
     * @return array{joins:string,where:string,params:array,sort:string,direction:string}
     */
    private static function buildQuery(array $filters): array
    {
        $joins = 'FROM dynamic_records r
                  JOIN applications a ON a.id = r.application_id
                  LEFT JOIN installations i ON i.id = r.installation_id';
        $where = ['1 = 1'];
        $params = [];

        if (!empty($filters['app_id'])) {
            $app = AppService::findRaw((string) $filters['app_id']);
            if (!$app) {
                throw ApiException::validation(['app_id' => ['Unknown application.']]);
            }
            $where[] = 'r.application_id = ?';
            $params[] = $app['id'];
        }

        $schema = null;
        if (!empty($filters['schema_id'])) {
            if (!is_numeric($filters['schema_id'])) {
                throw ApiException::validation(['schema_id' => ['schema_id must be an integer.']]);
            }
            $schemaRow = Database::fetch('SELECT * FROM record_schemas WHERE id = ?', [(int) $filters['schema_id']]);
            if (!$schemaRow) {
                throw ApiException::notFound('Record schema not found.', 'schema_not_found');
            }
            if (!empty($filters['app_id']) && AppService::requireRaw((string) $filters['app_id'])['id'] != $schemaRow['application_id']) {
                throw ApiException::validation(['schema_id' => ['Schema does not belong to the selected application.']]);
            }
            $schema = self::decodeSchemaRow($schemaRow);
            $where[] = 'r.schema_id = ?';
            $params[] = $schema['id'];
        }

        if (!empty($filters['from'])) {
            $from = self::parseDate((string) $filters['from'], 'from');
            $where[] = 'r.created_at >= ?';
            $params[] = $from . ' 00:00:00';
        }
        if (!empty($filters['to'])) {
            $to = self::parseDate((string) $filters['to'], 'to');
            $where[] = 'r.created_at < DATE_ADD(?, INTERVAL 1 DAY)';
            $params[] = $to . ' 00:00:00';
        }
        if (!empty($filters['search'])) {
            $search = trim((string) $filters['search']);
            $like = '%' . AppService::escapeLike($search) . '%';
            $clause = '(r.external_user_id LIKE ? OR i.installation_uid LIKE ? OR CAST(r.data AS CHAR) LIKE ?';
            array_push($params, $like, $like, $like);
            if (ctype_digit($search)) {
                $clause .= ' OR r.id = ?';
                $params[] = (int) $search;
            }
            $where[] = $clause . ')';
        }

        $fieldFilters = $filters['filters'] ?? [];
        if (is_array($fieldFilters) && $fieldFilters !== []) {
            if ($schema === null) {
                throw ApiException::validation(['filters' => ['Select a schema before filtering by record fields.']]);
            }
            $fieldMap = [];
            foreach ($schema['fields'] as $f) {
                $fieldMap[$f['name']] = $f;
            }
            foreach ($fieldFilters as $fieldName => $rawValue) {
                if (!isset($fieldMap[(string) $fieldName])) {
                    throw ApiException::validation(['filters' => ["Unknown filter field: {$fieldName}."]]);
                }
                if (!is_scalar($rawValue)) {
                    throw ApiException::validation(['filters' => ["Filter value for {$fieldName} must be a scalar."]]);
                }
                $field = $fieldMap[(string) $fieldName];
                $value = (string) $rawValue;
                if ($value === '') {
                    continue;
                }
                $path = '$."' . $field['name'] . '"';
                if (!empty($field['indexed'])) {
                    [$condition, $indexParam] = self::indexCondition($field, $value);
                    $where[] = 'EXISTS (SELECT 1 FROM dynamic_record_indexes dri WHERE dri.record_id = r.id AND dri.field_name = ? AND ' . $condition . ')';
                    $params[] = $field['name'];
                    $params[] = $indexParam;
                } else {
                    $where[] = 'JSON_UNQUOTE(JSON_EXTRACT(r.data, ?)) = ?';
                    $params[] = $path;
                    $params[] = self::jsonComparable($field, $value);
                }
            }
        }

        $sortMap = ['created_at' => 'r.created_at', 'updated_at' => 'r.updated_at', 'id' => 'r.id'];
        $sort = $sortMap[$filters['sort'] ?? 'created_at'] ?? 'r.created_at';
        $direction = strtolower((string) ($filters['order'] ?? 'desc')) === 'asc' ? 'ASC' : 'DESC';

        return [
            'joins' => $joins,
            'where' => implode(' AND ', $where),
            'params' => $params,
            'sort' => $sort,
            'direction' => $direction,
        ];
    }

    /** @return array{0:string,1:mixed} condition SQL and its bound value */
    private static function indexCondition(array $field, string $value): array
    {
        switch ($field['type']) {
            case 'string':
            case 'enum':
                return ['dri.string_value = ?', mb_substr($value, 0, 255)];
            case 'integer':
            case 'decimal':
                if (!is_numeric($value)) {
                    throw ApiException::validation(['filters' => ["Filter value for {$field['name']} must be numeric."]]);
                }
                return ['dri.number_value = ?', (float) $value];
            case 'boolean':
                return ['dri.bool_value = ?', in_array(strtolower($value), ['1', 'true', 'yes'], true) ? 1 : 0];
            case 'date':
                $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
                if (!$dt || $dt->format('Y-m-d') !== $value) {
                    throw ApiException::validation(['filters' => ["Filter value for {$field['name']} must be a date in YYYY-MM-DD format."]]);
                }
                return ['dri.date_value = ?', $value . ' 00:00:00'];
            case 'datetime':
                try {
                    $dt = (new \DateTimeImmutable($value, new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('UTC'));
                } catch (\Throwable) {
                    throw ApiException::validation(['filters' => ["Filter value for {$field['name']} must be a valid datetime."]]);
                }
                return ['dri.date_value = ?', $dt->format('Y-m-d H:i:s')];
        }
        return ['1 = 0', null];
    }

    private static function jsonComparable(array $field, string $value): string
    {
        return match ($field['type']) {
            'boolean' => in_array(strtolower($value), ['1', 'true', 'yes'], true) ? 'true' : 'false',
            default => $value,
        };
    }

    private static function parseDate(string $value, string $key): string
    {
        $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
        if (!$dt || $dt->format('Y-m-d') !== $value) {
            throw ApiException::validation([$key => ['Must be a date in YYYY-MM-DD format.']]);
        }
        return $value;
    }

    public static function list(array $filters): array
    {
        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $query = self::buildQuery($filters);
        $total = (int) Database::value("SELECT COUNT(*) {$query['joins']} WHERE {$query['where']}", $query['params']);
        $offset = ($page - 1) * $perPage;
        $rows = Database::fetchAll(
            "SELECT r.*, a.app_id, a.name AS app_name, i.installation_uid
             {$query['joins']}
             WHERE {$query['where']}
             ORDER BY {$query['sort']} {$query['direction']}, r.id {$query['direction']}
             LIMIT {$perPage} OFFSET {$offset}",
            $query['params']
        );
        return [
            'items' => array_map(fn (array $r) => self::format($r), $rows),
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
        ];
    }

    public static function exportRows(array $filters, int $limit = 10000): array
    {
        $query = self::buildQuery($filters);
        $limit = max(1, min(50000, $limit));
        $rows = Database::fetchAll(
            "SELECT r.*, a.app_id, a.name AS app_name, i.installation_uid
             {$query['joins']}
             WHERE {$query['where']}
             ORDER BY {$query['sort']} {$query['direction']}, r.id {$query['direction']}
             LIMIT {$limit}",
            $query['params']
        );
        return array_map(fn (array $r) => self::format($r), $rows);
    }

    public static function updateAdmin(array $record, mixed $data, int $ownerId, ?string $ipHash = null): array
    {
        $schemaRow = Database::fetch('SELECT * FROM record_schemas WHERE id = ?', [$record['schema_id']]);
        if (!$schemaRow) {
            throw ApiException::notFound('Record schema not found.', 'schema_not_found');
        }
        $schema = self::decodeSchemaRow($schemaRow);
        $normalized = self::validateData($schema, $data);
        Database::transaction(function () use ($record, $schema, $normalized, $ownerId, $ipHash): void {
            Database::execute(
                'UPDATE dynamic_records SET data = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
                [json_encode($normalized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $record['id']]
            );
            Database::execute('DELETE FROM dynamic_record_indexes WHERE record_id = ?', [$record['id']]);
            self::insertIndexes($schema, (int) $record['id'], $normalized);
            AuditService::owner($ownerId, 'record.updated', 'dynamic_record', (string) $record['id'], ['app_id' => $record['app_id'] ?? null, 'schema' => $schema['name']], $ipHash);
        });
        return self::find((int) $record['id']);
    }

    public static function deleteAdmin(array $record, int $ownerId, ?string $ipHash = null): void
    {
        Database::execute('DELETE FROM dynamic_records WHERE id = ?', [$record['id']]);
        AuditService::owner($ownerId, 'record.deleted', 'dynamic_record', (string) $record['id'], ['app_id' => $record['app_id'] ?? null, 'schema' => $record['schema_name']], $ipHash);
    }

    public static function stats(array $schema, ?string $appId = null): array
    {
        $schemaId = (int) $schema['id'];
        $total = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE schema_id = ?', [$schemaId]);
        $today = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE schema_id = ? AND created_at >= UTC_DATE()', [$schemaId]);
        $uniqueUsers = (int) Database::value('SELECT COUNT(DISTINCT external_user_id) FROM dynamic_records WHERE schema_id = ? AND external_user_id IS NOT NULL', [$schemaId]);
        $last = Database::value('SELECT MAX(created_at) FROM dynamic_records WHERE schema_id = ?', [$schemaId]);
        $from = gmdate('Y-m-d', time() - 6 * 86400) . ' 00:00:00';
        $rows = Database::fetchAll(
            'SELECT DATE(created_at) d, COUNT(*) c FROM dynamic_records WHERE schema_id = ? AND created_at >= ? GROUP BY DATE(created_at)',
            [$schemaId, $from]
        );
        $byDate = [];
        foreach ($rows as $r) {
            $byDate[$r['d']] = (int) $r['c'];
        }
        $daily = [];
        for ($i = 6; $i >= 0; $i--) {
            $date = gmdate('Y-m-d', time() - $i * 86400);
            $daily[] = ['date' => $date, 'count' => $byDate[$date] ?? 0];
        }
        return [
            'schema_id' => $schemaId,
            'schema' => $schema['name'],
            'total' => $total,
            'today' => $today,
            'last_7_days' => $daily,
            'unique_external_users' => $uniqueUsers,
            'last_record_at' => $last,
        ];
    }
}
