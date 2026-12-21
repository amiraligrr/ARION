<?php

declare(strict_types=1);

namespace Arion\Http;

use Arion\Core\ApiException;
use Arion\Core\Request;
use Arion\Core\Response;

abstract class Controller
{
    protected function owner(Request $req): array
    {
        if ($req->owner === null) {
            throw ApiException::unauthorized();
        }
        return $req->owner;
    }

    protected function app(Request $req): array
    {
        if ($req->application === null) {
            throw ApiException::unauthorized('Application authentication required.', 'invalid_api_key');
        }
        return $req->application;
    }

    protected function ownerId(Request $req): int
    {
        return (int) $this->owner($req)['id'];
    }

    protected function ipHash(Request $req): string
    {
        return $req->ipHash();
    }

    /** @return array{page:int,per_page:int} */
    protected function pagination(Request $req, int $defaultPerPage = 25): array
    {
        return [
            'page' => $req->queryInt('page', 1, 1),
            'per_page' => $req->queryInt('per_page', $defaultPerPage, 1, 100),
        ];
    }

    protected function data(mixed $data, int $status = 200, ?array $meta = null): Response
    {
        return Response::data($data, $meta, $status);
    }

    protected function paginated(array $items, int $total, int $page, int $perPage, array $extraMeta = []): Response
    {
        return Response::paginated($items, $total, $page, $perPage, $extraMeta);
    }

    protected function requireFields(Request $req, array $fields): void
    {
        $body = $req->body();
        $errors = [];
        foreach ($fields as $field) {
            if (!array_key_exists($field, $body) || $body[$field] === null || $body[$field] === '') {
                $errors[$field][] = 'This field is required.';
            }
        }
        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
    }
}
