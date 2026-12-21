<?php

declare(strict_types=1);

namespace Arion\Services;

use Arion\Core\ApiException;
use Arion\Core\Database;
use Arion\Core\Validator;

final class SchemaService
{
    public const FIELD_TYPES = ['string', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'json', 'enum'];
    private const FIELD_KEYS = ['name', 'type', 'required', 'default', 'max_length', 'min_length', 'min', 'max', 'enum', 'indexed', 'description'];

    public static function normalizeName(mixed $name, string $fieldKey = 'name'): string
    {
        if (!is_string($name) || !preg_match('/^[a-z][a-z0-9_]{0,63}$/', $name)) {
            throw ApiException::validation([$fieldKey => ['Must be lowercase letters, numbers and underscores, starting with a letter (max 64 chars).']]);
        }
        return $name;
    }

    /**
     * Validate and normalise a schema field definition list.
     * @return array<int,array<string,mixed>>
     */
    public static function normalizeFields(mixed $fields): array
    {
        if (!is_array($fields) || $fields === [] || !array_is_list($fields)) {
            throw ApiException::validation(['fields' => ['Fields must be a non-empty list.']]);
        }
        if (count($fields) > 40) {
            throw ApiException::validation(['fields' => ['A schema can have at most 40 fields.']]);
        }
        $errors = [];
        $normalized = [];
        $seen = [];
        $indexedCount = 0;
        foreach ($fields as $i => $field) {
            $prefix = "fields.{$i}";
            if (!is_array($field)) {
                $errors["{$prefix}"][] = 'Field definition must be an object.';
                continue;
            }
            foreach (array_keys($field) as $key) {
                if (!in_array($key, self::FIELD_KEYS, true)) {
                    $errors["{$prefix}.{$key}"][] = 'Unknown field option.';
                }
            }
            $name = $field['name'] ?? null;
            if (!is_string($name) || !preg_match('/^[a-z][a-z0-9_]{0,63}$/', $name)) {
                $errors["{$prefix}.name"][] = 'Field name must be lowercase letters, numbers and underscores (max 64 chars).';
                continue;
            }
            if (isset($seen[$name])) {
                $errors["{$prefix}.name"][] = "Duplicate field name: {$name}.";
                continue;
            }
            $seen[$name] = true;
            $type = $field['type'] ?? null;
            if (!is_string($type) || !in_array($type, self::FIELD_TYPES, true)) {
                $errors["{$prefix}.type"][] = 'Type must be one of: ' . implode(', ', self::FIELD_TYPES) . '.';
                continue;
            }
            $entry = ['name' => $name, 'type' => $type];
            $required = $field['required'] ?? false;
            if (!is_bool($required)) {
                $errors["{$prefix}.required"][] = 'Required must be a boolean.';
                $required = false;
            }
            $entry['required'] = $required;

            $indexed = $field['indexed'] ?? false;
            if (!is_bool($indexed)) {
                $errors["{$prefix}.indexed"][] = 'Indexed must be a boolean.';
                $indexed = false;
            }
            if ($indexed && $type === 'json') {
                $errors["{$prefix}.indexed"][] = 'JSON fields cannot be indexed.';
                $indexed = false;
            }
            $entry['indexed'] = $indexed;
            if ($indexed) {
                $indexedCount++;
            }
            if (isset($field['description'])) {
                if (!is_string($field['description']) || mb_strlen($field['description']) > 255) {
                    $errors["{$prefix}.description"][] = 'Description must be a string of at most 255 characters.';
                } else {
                    $entry['description'] = $field['description'];
                }
            }

            if ($type === 'string') {
                $maxLength = $field['max_length'] ?? 1000;
                if (!is_int($maxLength) || $maxLength < 1 || $maxLength > 5000) {
                    $errors["{$prefix}.max_length"][] = 'max_length must be an integer between 1 and 5000.';
                } else {
                    $entry['max_length'] = $maxLength;
                }
                if (array_key_exists('min_length', $field)) {
                    if (!is_int($field['min_length']) || $field['min_length'] < 0 || $field['min_length'] > ($entry['max_length'] ?? 5000)) {
                        $errors["{$prefix}.min_length"][] = 'min_length must be an integer between 0 and max_length.';
                    } else {
                        $entry['min_length'] = $field['min_length'];
                    }
                }
            }
            if ($type === 'integer' || $type === 'decimal') {
                $min = $field['min'] ?? null;
                $max = $field['max'] ?? null;
                if ($min !== null) {
                    if (!is_int($min) && !is_float($min)) {
                        $errors["{$prefix}.min"][] = 'min must be a number.';
                    } elseif ($type === 'integer' && !is_int($min)) {
                        $errors["{$prefix}.min"][] = 'min must be an integer for integer fields.';
                    } else {
                        $entry['min'] = $type === 'integer' ? (int) $min : (float) $min;
                    }
                }
                if ($max !== null) {
                    if (!is_int($max) && !is_float($max)) {
                        $errors["{$prefix}.max"][] = 'max must be a number.';
                    } elseif ($type === 'integer' && !is_int($max)) {
                        $errors["{$prefix}.max"][] = 'max must be an integer for integer fields.';
                    } else {
                        $entry['max'] = $type === 'integer' ? (int) $max : (float) $max;
                    }
                }
                if (isset($entry['min'], $entry['max']) && $entry['min'] > $entry['max']) {
                    $errors["{$prefix}.min"][] = 'min cannot be greater than max.';
                }
            }
            if ($type === 'enum') {
                $enum = $field['enum'] ?? null;
                if (!is_array($enum) || $enum === [] || !array_is_list($enum) || count($enum) > 50) {
                    $errors["{$prefix}.enum"][] = 'Enum fields require a list of 1 to 50 allowed string values.';
                } else {
                    $clean = [];
                    foreach ($enum as $option) {
                        if (!is_string($option) || $option === '' || mb_strlen($option) > 100) {
                            $errors["{$prefix}.enum"][] = 'Enum values must be non-empty strings of at most 100 characters.';
                            continue;
                        }
                        $clean[] = $option;
                    }
                    if (count(array_unique($clean)) !== count($clean)) {
                        $errors["{$prefix}.enum"][] = 'Enum values must be unique.';
                    }
                    $entry['enum'] = array_values($clean);
                }
            }
            if (array_key_exists('default', $field) && $field['default'] !== null) {
                $check = self::checkValue($entry, $field['default']);
                if (!$check['ok']) {
                    $errors["{$prefix}.default"][] = 'Invalid default value: ' . $check['error'];
                } else {
                    $entry['default'] = $check['value'];
                }
            }
            $normalized[] = $entry;
        }
        if ($indexedCount > 10) {
            $errors['fields'][] = 'At most 10 indexed fields are allowed per schema.';
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
        return $normalized;
    }

    /**
     * Validate a single value against a normalised field definition.
     * @return array{ok:bool,value?:mixed,error?:string}
     */
    public static function checkValue(array $field, mixed $value): array
    {
        $type = $field['type'];
        switch ($type) {
            case 'string':
                if (!is_string($value)) {
                    return ['ok' => false, 'error' => 'Must be a string.'];
                }
                if (str_contains($value, "\0")) {
                    return ['ok' => false, 'error' => 'Must not contain null bytes.'];
                }
                $len = mb_strlen($value);
                $max = (int) ($field['max_length'] ?? 1000);
                if ($len > $max) {
                    return ['ok' => false, 'error' => "Must be at most {$max} characters."];
                }
                if (isset($field['min_length']) && $len < (int) $field['min_length']) {
                    return ['ok' => false, 'error' => 'Must be at least ' . (int) $field['min_length'] . ' characters.'];
                }
                return ['ok' => true, 'value' => $value];
            case 'integer':
                if (is_bool($value) || !is_int($value)) {
                    return ['ok' => false, 'error' => 'Must be an integer.'];
                }
                if (isset($field['min']) && $value < $field['min']) {
                    return ['ok' => false, 'error' => "Must be at least {$field['min']}."];
                }
                if (isset($field['max']) && $value > $field['max']) {
                    return ['ok' => false, 'error' => "Must be at most {$field['max']}."];
                }
                return ['ok' => true, 'value' => $value];
            case 'decimal':
                if (is_bool($value) || (!is_int($value) && !is_float($value)) || !is_finite((float) $value)) {
                    return ['ok' => false, 'error' => 'Must be a number.'];
                }
                $num = (float) $value;
                if (isset($field['min']) && $num < $field['min']) {
                    return ['ok' => false, 'error' => "Must be at least {$field['min']}."];
                }
                if (isset($field['max']) && $num > $field['max']) {
                    return ['ok' => false, 'error' => "Must be at most {$field['max']}."];
                }
                return ['ok' => true, 'value' => $num];
            case 'boolean':
                if (!is_bool($value)) {
                    return ['ok' => false, 'error' => 'Must be a boolean.'];
                }
                return ['ok' => true, 'value' => $value];
            case 'date':
                if (!is_string($value)) {
                    return ['ok' => false, 'error' => 'Must be a date string in YYYY-MM-DD format.'];
                }
                $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
                if (!$dt || $dt->format('Y-m-d') !== $value) {
                    return ['ok' => false, 'error' => 'Must be a date in YYYY-MM-DD format.'];
                }
                return ['ok' => true, 'value' => $value];
            case 'datetime':
                if (!is_string($value)) {
                    return ['ok' => false, 'error' => 'Must be an ISO-8601 datetime string.'];
                }
                try {
                    $dt = new \DateTimeImmutable($value, new \DateTimeZone('UTC'));
                    $utc = $dt->setTimezone(new \DateTimeZone('UTC'));
                    if ((int) $utc->format('Y') < 1970 || (int) $utc->format('Y') > 2200) {
                        return ['ok' => false, 'error' => 'Datetime is out of the supported range.'];
                    }
                    return ['ok' => true, 'value' => $utc->format('Y-m-d\TH:i:s\Z')];
                } catch (\Throwable) {
                    return ['ok' => false, 'error' => 'Must be a valid ISO-8601 datetime.'];
                }
            case 'json':
                if ($value === null) {
                    return ['ok' => false, 'error' => 'Must be valid JSON.'];
                }
                $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                if ($encoded === false) {
                    return ['ok' => false, 'error' => 'Must be valid JSON.'];
                }
                if (strlen($encoded) > 16384) {
                    return ['ok' => false, 'error' => 'JSON value must be at most 16 KB.'];
                }
                return ['ok' => true, 'value' => $value];
            case 'enum':
                if (!is_string($value) || !in_array($value, $field['enum'] ?? [], true)) {
                    return ['ok' => false, 'error' => 'Must be one of: ' . implode(', ', $field['enum'] ?? []) . '.'];
                }
                return ['ok' => true, 'value' => $value];
        }
        return ['ok' => false, 'error' => 'Unsupported field type.'];
    }

    public static function format(array $row, ?int $recordsCount = null): array
    {
        $data = [
            'id' => (int) $row['id'],
            'application_id' => (int) $row['application_id'],
            'name' => $row['name'],
            'description' => $row['description'],
            'fields' => json_decode((string) $row['fields'], true) ?? [],
            'retention_days' => $row['retention_days'] !== null ? (int) $row['retention_days'] : null,
            'version' => (int) $row['version'],
            'enabled' => (bool) $row['enabled'],
            'created_at' => $row['created_at'],
            'updated_at' => $row['updated_at'],
        ];
        if ($recordsCount !== null) {
            $data['records_count'] = $recordsCount;
        }
        if (isset($row['app_id'])) {
            $data['app_id'] = $row['app_id'];
            $data['app_name'] = $row['app_name'] ?? null;
        }
        return $data;
    }

    public static function find(int $id): array
    {
        $row = Database::fetch(
            'SELECT s.*, a.app_id, a.name AS app_name FROM record_schemas s JOIN applications a ON a.id = s.application_id WHERE s.id = ?',
            [$id]
        );
        if (!$row) {
            throw ApiException::notFound('Record schema not found.', 'schema_not_found');
        }
        $count = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE schema_id = ?', [$id]);
        return self::format($row, $count);
    }

    public static function findByAppAndName(int $appDbId, string $name): ?array
    {
        $row = Database::fetch('SELECT * FROM record_schemas WHERE application_id = ? AND name = ?', [$appDbId, $name]);
        return $row ?: null;
    }

    public static function listAll(?int $appDbId = null): array
    {
        $sql = 'SELECT s.*, a.app_id, a.name AS app_name,
                       (SELECT COUNT(*) FROM dynamic_records r WHERE r.schema_id = s.id) AS records_count
                FROM record_schemas s JOIN applications a ON a.id = s.application_id';
        $params = [];
        if ($appDbId !== null) {
            $sql .= ' WHERE s.application_id = ?';
            $params[] = $appDbId;
        }
        $sql .= ' ORDER BY a.name ASC, s.name ASC';
        return array_map(fn (array $r) => self::format($r, (int) $r['records_count']), Database::fetchAll($sql, $params));
    }

    public static function listForClient(int $appDbId): array
    {
        $rows = Database::fetchAll(
            'SELECT * FROM record_schemas WHERE application_id = ? AND enabled = 1 ORDER BY name',
            [$appDbId]
        );
        return array_map(fn (array $r) => [
            'name' => $r['name'],
            'description' => $r['description'],
            'fields' => json_decode((string) $r['fields'], true) ?? [],
            'version' => (int) $r['version'],
            'retention_days' => $r['retention_days'] !== null ? (int) $r['retention_days'] : null,
        ], $rows);
    }

    public static function create(array $app, array $data, int $ownerId, ?string $ipHash = null): array
    {
        $name = self::normalizeName($data['name'] ?? null);
        $description = $data['description'] ?? null;
        if ($description !== null && (!is_string($description) || mb_strlen($description) > 500)) {
            throw ApiException::validation(['description' => ['Description must be at most 500 characters.']]);
        }
        $fields = self::normalizeFields($data['fields'] ?? null);
        $retention = self::normalizeRetention($data['retention_days'] ?? null);
        if (self::findByAppAndName((int) $app['id'], $name)) {
            throw ApiException::conflict("A schema named \"{$name}\" already exists for this application.", 'schema_exists');
        }
        $id = Database::insert(
            'INSERT INTO record_schemas (application_id, name, description, fields, retention_days, version, enabled, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 1, 1, UTC_TIMESTAMP(), UTC_TIMESTAMP())',
            [$app['id'], $name, $description, json_encode($fields, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $retention]
        );
        AuditService::owner($ownerId, 'schema.created', 'record_schema', (string) $id, ['application_id' => $app['app_id'], 'name' => $name], $ipHash);
        return self::find($id);
    }

    public static function update(array $schema, array $data, int $ownerId, ?string $ipHash = null): array
    {
        $updates = [];
        if (array_key_exists('description', $data)) {
            $desc = $data['description'];
            if ($desc !== null && (!is_string($desc) || mb_strlen($desc) > 500)) {
                throw ApiException::validation(['description' => ['Description must be at most 500 characters.']]);
            }
            $updates['description'] = $desc;
        }
        if (array_key_exists('retention_days', $data)) {
            $updates['retention_days'] = self::normalizeRetention($data['retention_days']);
        }
        if (array_key_exists('enabled', $data)) {
            if (!is_bool($data['enabled'])) {
                throw ApiException::validation(['enabled' => ['Enabled must be a boolean.']]);
            }
            $updates['enabled'] = $data['enabled'] ? 1 : 0;
        }
        if (array_key_exists('fields', $data)) {
            $newFields = self::normalizeFields($data['fields']);
            $recordsCount = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE schema_id = ?', [$schema['id']]);
            if ($recordsCount > 0) {
                $oldByName = [];
                foreach ($schema['fields'] as $f) {
                    $oldByName[$f['name']] = $f;
                }
                $newByName = [];
                foreach ($newFields as $f) {
                    $newByName[$f['name']] = $f;
                }
                foreach ($oldByName as $name => $oldField) {
                    if (!isset($newByName[$name])) {
                        throw ApiException::conflict("Cannot remove field \"{$name}\" while records exist. Delete the records first.", 'schema_incompatible');
                    }
                    if ($newByName[$name]['type'] !== $oldField['type']) {
                        throw ApiException::conflict("Cannot change the type of field \"{$name}\" while records exist.", 'schema_incompatible');
                    }
                }
                foreach ($newByName as $name => $newField) {
                    if (!isset($oldByName[$name]) && !empty($newField['required']) && !array_key_exists('default', $newField)) {
                        throw ApiException::conflict("New field \"{$name}\" must be optional or have a default while records exist.", 'schema_incompatible');
                    }
                }
            }
            $updates['fields'] = json_encode($newFields, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $updates['version'] = (int) $schema['version'] + 1;
        }
        if ($updates === []) {
            return self::find((int) $schema['id']);
        }
        $set = implode(', ', array_map(fn (string $f) => "{$f} = ?", array_keys($updates)));
        $params = array_values($updates);
        $params[] = $schema['id'];
        Database::execute("UPDATE record_schemas SET {$set}, updated_at = UTC_TIMESTAMP() WHERE id = ?", $params);
        AuditService::owner($ownerId, 'schema.updated', 'record_schema', (string) $schema['id'], ['application_id' => $schema['app_id'] ?? null, 'fields' => array_keys($updates)], $ipHash);
        return self::find((int) $schema['id']);
    }

    public static function delete(array $schema, bool $force, int $ownerId, ?string $ipHash = null): array
    {
        $count = (int) Database::value('SELECT COUNT(*) FROM dynamic_records WHERE schema_id = ?', [$schema['id']]);
        if ($count > 0 && !$force) {
            throw ApiException::conflict("This schema still has {$count} records. Pass force=true to delete the schema and its records.", 'schema_has_records', ['records_count' => $count]);
        }
        Database::execute('DELETE FROM record_schemas WHERE id = ?', [$schema['id']]);
        AuditService::owner($ownerId, 'schema.deleted', 'record_schema', (string) $schema['id'], ['application_id' => $schema['app_id'] ?? null, 'name' => $schema['name'], 'deleted_records' => $count, 'forced' => $force], $ipHash);
        return ['deleted_records' => $count];
    }

    private static function normalizeRetention(mixed $value): ?int
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_string($value) && ctype_digit($value)) {
            $value = (int) $value;
        }
        if (!is_int($value) || $value < 1 || $value > 3650) {
            throw ApiException::validation(['retention_days' => ['Retention days must be an integer between 1 and 3650, or null for the platform default.']]);
        }
        return $value;
    }

    public static function docs(array $schema): array
    {
        $example = IntegrationDocService::examplePayload($schema['fields']);
        $fieldLines = [];
        $fieldLines[] = '| Field | Type | Required | Constraints | Indexed |';
        $fieldLines[] = '| --- | --- | --- | --- | --- |';
        foreach ($schema['fields'] as $f) {
            $constraints = [];
            if (isset($f['max_length'])) {
                $constraints[] = "max length {$f['max_length']}";
            }
            if (isset($f['min_length'])) {
                $constraints[] = "min length {$f['min_length']}";
            }
            if (isset($f['min'])) {
                $constraints[] = "min {$f['min']}";
            }
            if (isset($f['max'])) {
                $constraints[] = "max {$f['max']}";
            }
            if (!empty($f['enum'])) {
                $constraints[] = 'values: ' . implode(', ', $f['enum']);
            }
            if (array_key_exists('default', $f)) {
                $constraints[] = 'default: ' . json_encode($f['default'], JSON_UNESCAPED_UNICODE);
            }
            if (!empty($f['description'])) {
                $constraints[] = $f['description'];
            }
            $fieldLines[] = '| `' . $f['name'] . '` | ' . $f['type'] . ' | ' . (!empty($f['required']) ? 'yes' : 'no') . ' | ' . ($constraints === [] ? '—' : implode('; ', $constraints)) . ' | ' . (!empty($f['indexed']) ? 'yes' : 'no') . ' |';
        }
        $payload = ['schema' => $schema['name'], 'data' => $example];
        $payloadJson = json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $keyExample = 'arion_pk_<PUBLIC_CLIENT_KEY>';
        $base = AppService::apiBaseUrl();
        $markdown = implode("\n", [
            "# Record schema: `{$schema['name']}`",
            '',
            ($schema['description'] ?? '') !== '' ? $schema['description'] : 'No description provided.',
            '',
            "- Application: `{$schema['app_id']}`",
            "- Schema version: `{$schema['version']}`",
            '- Endpoint: `POST ' . $base . '/sdk/records`',
            '- Retention: ' . ($schema['retention_days'] !== null ? $schema['retention_days'] . ' days' : 'platform default'),
            '',
            '## Fields',
            '',
            implode("\n", $fieldLines),
            '',
            '## Request example',
            '',
            '```http',
            'POST /api/v1/sdk/records HTTP/1.1',
            'Host: ' . parse_url($base, PHP_URL_HOST) . (parse_url($base, PHP_URL_PORT) ? ':' . parse_url($base, PHP_URL_PORT) : ''),
            'Content-Type: application/json',
            "X-ARION-Key: {$keyExample}",
            '',
            $payloadJson,
            '```',
            '',
            '`installation_id` is optional. When supplied (the SDK does this automatically) the record is linked to that anonymous installation and its identified user id.',
            '',
            '## Android SDK',
            '',
            '```kotlin',
            'ARION.record("' . $schema['name'] . '", mapOf(',
            implode(",\n", array_map(function (string $k, mixed $v): string {
                $encoded = is_string($v) ? '"' . addslashes($v) . '"' : json_encode($v, JSON_UNESCAPED_UNICODE);
                return "    \"{$k}\" to {$encoded}";
            }, array_keys($example), array_values($example))),
            '))',
            '```',
            '',
            '## Response',
            '',
            '```json',
            '{"data": {"id": 123, "schema": "' . $schema['name'] . '", "created_at": "2026-01-01 12:00:00.000"}}',
            '```',
            '',
            'Validation failures return HTTP 422 with `error.code = "record_validation_failed"` and per-field messages in `error.details.fields`. Unknown fields are rejected.',
            '',
            '---',
            'Powered by ARION',
            '(Amiraligrr Resource & Infrastructure Operations Network)',
            '',
            'founded by Amiraligrr , for everyone , everywhere',
        ]);
        return [
            'schema' => $schema['name'],
            'app_id' => $schema['app_id'] ?? null,
            'version' => $schema['version'],
            'endpoint' => 'POST /api/v1/sdk/records',
            'example' => $payload,
            'markdown' => $markdown,
        ];
    }
}
