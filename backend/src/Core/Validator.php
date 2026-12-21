<?php

declare(strict_types=1);

namespace Arion\Core;

final class Validator
{
    /**
     * Validate input against a rule map. Returns only validated keys.
     *
     * Supported rules: required, nullable, string, integer, numeric, boolean, array,
     * email, url, uuid, date, datetime, slug, json, min:N, max:N, in:a,b,c, regex:/.../
     */
    public static function validate(array $data, array $rules): array
    {
        $result = [];
        $errors = [];

        foreach ($rules as $field => $ruleSpec) {
            $tokens = is_array($ruleSpec) ? $ruleSpec : explode('|', (string) $ruleSpec);
            $required = in_array('required', $tokens, true);
            $nullable = in_array('nullable', $tokens, true);
            $type = 'string';
            $known = ['required', 'nullable', 'string', 'integer', 'numeric', 'boolean', 'array', 'email', 'url', 'uuid', 'date', 'datetime', 'slug', 'json'];
            foreach ($tokens as $t) {
                if (in_array($t, ['string', 'integer', 'numeric', 'boolean', 'array', 'email', 'url', 'uuid', 'date', 'datetime', 'slug', 'json'], true)) {
                    $type = $t === 'email' || $t === 'url' || $t === 'uuid' || $t === 'date' || $t === 'datetime' || $t === 'slug' ? 'string' : $t;
                }
            }

            if (!array_key_exists($field, $data) || $data[$field] === null || $data[$field] === '') {
                if ($required) {
                    $errors[$field][] = 'This field is required.';
                }
                if (array_key_exists($field, $data) && $nullable) {
                    $result[$field] = null;
                }
                continue;
            }
            $value = $data[$field];

            // Type coercion + validation
            try {
                switch ($type) {
                    case 'integer':
                        if (is_bool($value) || !is_numeric($value) || (string) (int) $value !== trim((string) $value) && !is_int($value) && !(is_float($value) && floor($value) == $value)) {
                            throw new \InvalidArgumentException('Must be an integer.');
                        }
                        $value = (int) $value;
                        break;
                    case 'numeric':
                        if (is_bool($value) || !is_numeric($value)) {
                            throw new \InvalidArgumentException('Must be a number.');
                        }
                        $value = (float) $value;
                        break;
                    case 'boolean':
                        if (is_bool($value)) {
                            $value = $value;
                        } elseif (in_array($value, [1, '1', 'true'], true)) {
                            $value = true;
                        } elseif (in_array($value, [0, '0', 'false'], true)) {
                            $value = false;
                        } else {
                            throw new \InvalidArgumentException('Must be a boolean.');
                        }
                        break;
                    case 'array':
                        if (!is_array($value)) {
                            throw new \InvalidArgumentException('Must be an array or object.');
                        }
                        break;
                    case 'json':
                        if (is_string($value)) {
                            $value = json_decode($value, true, 64, JSON_THROW_ON_ERROR);
                        } elseif (!is_array($value) && !is_bool($value) && !is_int($value) && !is_float($value) && $value !== null) {
                            throw new \InvalidArgumentException('Must be valid JSON.');
                        }
                        break;
                    case 'string':
                        if (!is_string($value)) {
                            if (is_int($value) || is_float($value)) {
                                $value = (string) $value;
                            } else {
                                throw new \InvalidArgumentException('Must be a string.');
                            }
                        }
                        $value = trim($value);
                        break;
                }

                foreach ($tokens as $t) {
                    if (str_starts_with($t, 'min:')) {
                        $min = (float) substr($t, 4);
                        $len = (is_int($value) || is_float($value)) ? $value : mb_strlen((string) $value);
                        if ($len < $min) {
                            throw new \InvalidArgumentException("Must be at least {$min}.");
                        }
                    }
                    if (str_starts_with($t, 'max:')) {
                        $max = (float) substr($t, 4);
                        $len = (is_int($value) || is_float($value)) ? $value : mb_strlen((string) $value);
                        if ($len > $max) {
                            throw new \InvalidArgumentException("Must not be greater than {$max}.");
                        }
                    }
                    if (str_starts_with($t, 'in:')) {
                        $allowed = explode(',', substr($t, 3));
                        if (!in_array((string) $value, $allowed, true)) {
                            throw new \InvalidArgumentException('Must be one of: ' . implode(', ', $allowed) . '.');
                        }
                    }
                    if (str_starts_with($t, 'regex:')) {
                        $pattern = substr($t, 6);
                        if (@preg_match($pattern, (string) $value) !== 1) {
                            throw new \InvalidArgumentException('Has an invalid format.');
                        }
                    }
                }

                if (in_array('email', $tokens, true) && !filter_var($value, FILTER_VALIDATE_EMAIL)) {
                    throw new \InvalidArgumentException('Must be a valid email address.');
                }
                if (in_array('url', $tokens, true)) {
                    $parts = parse_url((string) $value);
                    if (!filter_var($value, FILTER_VALIDATE_URL) || !isset($parts['scheme']) || !in_array(strtolower($parts['scheme']), ['http', 'https'], true)) {
                        throw new \InvalidArgumentException('Must be a valid http(s) URL.');
                    }
                }
                if (in_array('uuid', $tokens, true) && !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i', $value)) {
                    throw new \InvalidArgumentException('Must be a valid UUID.');
                }
                if (in_array('slug', $tokens, true) && !preg_match('/^[a-z][a-z0-9_]{1,63}$/', $value)) {
                    throw new \InvalidArgumentException('Must be lowercase letters, numbers, and underscores (start with a letter).');
                }
                if (in_array('date', $tokens, true)) {
                    $dt = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('UTC'));
                    if (!$dt || $dt->format('Y-m-d') !== $value) {
                        throw new \InvalidArgumentException('Must be a date in YYYY-MM-DD format.');
                    }
                }
                if (in_array('datetime', $tokens, true)) {
                    try {
                        $dt = new \DateTimeImmutable($value, new \DateTimeZone('UTC'));
                        $value = $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
                    } catch (\Throwable) {
                        throw new \InvalidArgumentException('Must be a valid datetime.');
                    }
                }
                $result[$field] = $value;
            } catch (\InvalidArgumentException $e) {
                $errors[$field][] = $e->getMessage();
            } catch (\JsonException) {
                $errors[$field][] = 'Must be valid JSON.';
            }
        }

        if ($errors !== []) {
            throw ApiException::validation($errors);
        }
        return $result;
    }

    public static function assert(bool $condition, string $field, string $message): void
    {
        if (!$condition) {
            throw ApiException::validation([$field => [$message]]);
        }
    }
}
