<?php

declare(strict_types=1);

namespace Arion\Core;

final class Router
{
    /** @var array<int,array{method:string,path:string,regex:string,handler:callable|array,middleware:array,group:string}> */
    private array $routes = [];

    public function get(string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $this->add('GET', $path, $handler, $middleware, $group);
    }

    public function post(string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $this->add('POST', $path, $handler, $middleware, $group);
    }

    public function put(string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $this->add('PUT', $path, $handler, $middleware, $group);
    }

    public function patch(string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $this->add('PATCH', $path, $handler, $middleware, $group);
    }

    public function delete(string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $this->add('DELETE', $path, $handler, $middleware, $group);
    }

    public function add(string $method, string $path, callable|array $handler, array $middleware = [], string $group = ''): void
    {
        $normalized = '/' . trim($path, '/');
        $regex = '#^' . preg_replace('#\{([a-zA-Z_][a-zA-Z0-9_]*)\}#', '(?P<$1>[^/]+)', $normalized) . '$#';
        $this->routes[] = [
            'method' => strtoupper($method),
            'path' => $normalized,
            'regex' => $regex,
            'handler' => $handler,
            'middleware' => $middleware,
            'group' => $group,
        ];
    }

    /** @return array<int,array{method:string,path:string,group:string}> */
    public function listRoutes(): array
    {
        return array_map(
            fn (array $r) => ['method' => $r['method'], 'path' => $r['path'], 'group' => $r['group']],
            $this->routes
        );
    }

    public function dispatch(Request $request): Response
    {
        $allowed = [];
        foreach ($this->routes as $route) {
            if (!preg_match($route['regex'], $request->path, $matches)) {
                continue;
            }
            if ($route['method'] !== $request->method) {
                $allowed[] = $route['method'];
                continue;
            }
            $params = [];
            foreach ($matches as $key => $value) {
                if (is_string($key)) {
                    $params[$key] = rawurldecode($value);
                }
            }
            $handler = $route['handler'];
            $pipeline = function (Request $req) use ($handler, $params): Response {
                if (is_array($handler)) {
                    [$class, $method] = $handler;
                    $controller = new $class();
                    $result = $controller->$method($req, $params);
                } else {
                    $result = $handler($req, $params);
                }
                if ($result instanceof Response) {
                    return $result;
                }
                if (is_array($result)) {
                    return Response::data($result);
                }
                return Response::text((string) $result);
            };

            $middleware = array_reverse($route['middleware']);
            foreach ($middleware as $mw) {
                $next = $pipeline;
                $pipeline = function (Request $req) use ($mw, $next): Response {
                    return $mw($req, $next);
                };
            }
            return $pipeline($request);
        }

        if ($allowed !== []) {
            $allowed = array_values(array_unique($allowed));
            $response = Response::error(405, 'method_not_allowed', 'HTTP method not allowed for this endpoint.');
            $response->headers['Allow'] = implode(', ', $allowed);
            return $response;
        }
        return Response::error(404, 'not_found', 'Endpoint not found.');
    }
}
