<?php

declare(strict_types=1);

namespace Arion\Controllers;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;
use Arion\Http\Controller;
use Arion\Services\AppService;
use Arion\Services\RecordService;
use Arion\Services\SchemaService;

final class RecordController extends Controller
{
    /** @return array<string,mixed> */
    private function filters(Request $req): array
    {
        $filters = [
            'app_id' => $req->queryString('app_id'),
            'schema_id' => $req->queryString('schema_id'),
            'search' => $req->queryString('search'),
            'from' => $req->queryString('from'),
            'to' => $req->queryString('to'),
            'sort' => $req->queryString('sort', 'created_at'),
            'order' => $req->queryString('order', 'desc'),
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', 25, 1, 100),
        ];
        $fieldFilters = $req->query('filters');
        if (is_array($fieldFilters)) {
            $filters['filters'] = $fieldFilters;
        }
        return $filters;
    }

    public function index(Request $req, array $params): Response
    {
        $result = RecordService::list($this->filters($req));
        return Response::data($result['items'], [
            'page' => $result['page'],
            'per_page' => $result['per_page'],
            'total' => $result['total'],
            'total_pages' => (int) ceil($result['total'] / max(1, $result['per_page'])),
        ]);
    }

    public function show(Request $req, array $params): Response
    {
        return Response::data(RecordService::find($this->recordId($params)));
    }

    public function store(Request $req, array $params): Response
    {
        $appRef = $req->input('application_id');
        if (!is_string($appRef) && !is_int($appRef)) {
            throw ApiException::validation(['application_id' => ['application_id is required.']]);
        }
        $app = AppService::requireRaw((string) $appRef);
        $schemaId = $req->input('schema_id');
        if (!is_int($schemaId) && !(is_string($schemaId) && ctype_digit($schemaId))) {
            throw ApiException::validation(['schema_id' => ['schema_id is required.']]);
        }
        $record = RecordService::createAdmin($app, (int) $schemaId, $req->input('data'), $this->ownerId($req), $req->ipHash());
        return Response::data($record, null, 201);
    }

    public function update(Request $req, array $params): Response
    {
        $record = RecordService::find($this->recordId($params));
        $body = $req->body();
        if (!array_key_exists('data', $body)) {
            throw ApiException::validation(['data' => ['The data field is required.']]);
        }
        $updated = RecordService::updateAdmin($record, $body['data'], $this->ownerId($req), $req->ipHash());
        return Response::data($updated);
    }

    public function destroy(Request $req, array $params): Response
    {
        $record = RecordService::find($this->recordId($params));
        RecordService::deleteAdmin($record, $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true]);
    }

    public function stats(Request $req, array $params): Response
    {
        $schemaId = $req->queryString('schema_id');
        if ($schemaId === null || !ctype_digit($schemaId)) {
            throw ApiException::validation(['schema_id' => ['A valid schema_id query parameter is required.']]);
        }
        $schema = SchemaService::find((int) $schemaId);
        return Response::data(RecordService::stats($schema));
    }

    public function export(Request $req, array $params): Response
    {
        $filters = $this->filters($req);
        $format = strtolower((string) $req->queryString('format', 'csv'));
        if (!in_array($format, ['csv', 'json'], true)) {
            throw ApiException::validation(['format' => ['format must be csv or json.']]);
        }
        $limit = $req->queryInt('limit', 10000, 1, 50000);
        $rows = RecordService::exportRows($filters, $limit);
        $slug = preg_replace('/[^a-zA-Z0-9_-]/', '', (string) ($filters['app_id'] ?? 'all')) ?: 'all';
        $filename = "arion-records-{$slug}-" . gmdate('Ymd-His') . '.' . $format;

        if ($format === 'csv') {
            return Response::stream(function () use ($rows): void {
                $out = fopen('php://output', 'w');
                if ($out === false) {
                    return;
                }
                fwrite($out, "\xEF\xBB\xBF");
                fputcsv($out, ['id', 'app_id', 'schema', 'installation_uid', 'external_user_id', 'data', 'created_at']);
                foreach ($rows as $row) {
                    $cells = [
                        $row['id'],
                        $row['app_id'],
                        $row['schema_name'],
                        $row['installation_uid'] ?? '',
                        $row['external_user_id'] ?? '',
                        json_encode($row['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                        $row['created_at'],
                    ];
                    $cells = array_map(fn ($c) => is_string($c) && $c !== '' && in_array($c[0], ['=', '+', '-', '@'], true) ? "'" . $c : $c, $cells);
                    fputcsv($out, $cells);
                }
                fclose($out);
            }, 'text/csv; charset=utf-8', $filename);
        }
        return Response::stream(function () use ($rows): void {
            echo '[';
            foreach ($rows as $i => $row) {
                if ($i > 0) {
                    echo ',';
                }
                echo json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            }
            echo ']';
        }, 'application/json; charset=utf-8', $filename);
    }

    private function recordId(array $params): int
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Record not found.', 'record_not_found');
        }
        return (int) $params['id'];
    }
}
