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

final class SchemaController extends Controller
{
    public function index(Request $req, array $params): Response
    {
        $appId = $req->queryString('app_id');
        $appDbId = null;
        if ($appId !== null) {
            $appDbId = (int) AppService::requireRaw($appId)['id'];
        }
        return Response::data(['items' => SchemaService::listAll($appDbId)]);
    }

    public function store(Request $req, array $params): Response
    {
        $app = AppService::requireRaw((string) $req->input('application_id', ''));
        $schema = SchemaService::create($app, $req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($schema, null, 201);
    }

    public function show(Request $req, array $params): Response
    {
        return Response::data(SchemaService::find($this->schemaId($params)));
    }

    public function update(Request $req, array $params): Response
    {
        $schema = SchemaService::find($this->schemaId($params));
        $updated = SchemaService::update($schema, $req->body(), $this->ownerId($req), $req->ipHash());
        return Response::data($updated);
    }

    public function destroy(Request $req, array $params): Response
    {
        $schema = SchemaService::find($this->schemaId($params));
        $result = SchemaService::delete($schema, $req->queryBool('force'), $this->ownerId($req), $req->ipHash());
        return Response::data(['success' => true, 'deleted_records' => $result['deleted_records']]);
    }

    public function docs(Request $req, array $params): Response
    {
        $schema = SchemaService::find($this->schemaId($params));
        return Response::data(SchemaService::docs($schema));
    }

    public function stats(Request $req, array $params): Response
    {
        $schema = SchemaService::find($this->schemaId($params));
        return Response::data(RecordService::stats($schema));
    }

    private function schemaId(array $params): int
    {
        if (!ctype_digit((string) ($params['id'] ?? ''))) {
            throw ApiException::notFound('Record schema not found.', 'schema_not_found');
        }
        return (int) $params['id'];
    }
}
