<?php
/**
 * Local-only router for PHP's built-in web server. Production serving is the
 * shipped Apache `.htaccess`; this file exists only so a `dist/` build can be
 * smoke-tested with `php -S` (which ignores `.htaccess` entirely).
 *
 * Usage (from the repository root):
 *   npm run build:draft
 *   php -S localhost:8000 -t dist scripts/php-router.php
 *   -> http://localhost:8000/draft/
 *
 * The /draft/ build addresses assets absolutely under /draft/, but here the
 * docroot is dist/ itself, so this router strips that prefix, serves real
 * files, returns real 404s for missing file-like requests, and answers
 * extensionless client routes (/draft/lab, /draft/meta, ...) with the shell —
 * the same contract as public/.htaccess. It also works for the root build
 * (npm run build) where no prefix is present.
 */

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
    http_response_code(403);
    echo '403 Forbidden';
    return true;
}

$root = realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__);
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/');

if ($root === false || str_contains($uri, "\0")) {
    http_response_code(400);
    echo '400 Bad Request';
    return true;
}

// Deployment prefix to strip (default /draft/ for the shared-hosting
// build). Override with SMOKE_BASE_PREFIX=/custom for other VITE_BASE
// subdirectories; '/' or '' disables stripping (root build).
$prefix = getenv('SMOKE_BASE_PREFIX') ?: '/draft';
$prefix = '/' . trim($prefix, '/');
if ($prefix !== '/') {
    if ($uri === $prefix) {
        $uri = '/';
    } elseif (str_starts_with($uri, $prefix . '/')) {
        $uri = '/' . substr($uri, strlen($prefix) + 1);
    }
}

// Block dotfile probing (e.g. .htaccess, .git, .env), mirroring .htaccess.
if (preg_match('#(^|/)\.#', $uri)) {
    http_response_code(404);
    echo '404 Not Found';
    return true;
}

$file = $root . $uri;

if (is_dir($file)) {
    $index = rtrim($file, '/') . '/index.html';
    if (is_file($index)) {
        $file = $index;
    }
}

$resolvedFile = realpath($file);
if (
    $resolvedFile !== false &&
    is_file($resolvedFile) &&
    str_starts_with($resolvedFile, $root . DIRECTORY_SEPARATOR)
) {
    $mimeByExtension = [
        'html' => 'text/html; charset=UTF-8',
        'js' => 'text/javascript; charset=UTF-8',
        'mjs' => 'text/javascript; charset=UTF-8',
        'css' => 'text/css; charset=UTF-8',
        'json' => 'application/json',
        'webmanifest' => 'application/manifest+json',
        'png' => 'image/png',
        'svg' => 'image/svg+xml',
        'ico' => 'image/x-icon',
        'woff2' => 'font/woff2',
        'xml' => 'application/xml; charset=UTF-8',
        'txt' => 'text/plain; charset=UTF-8',
    ];
    $extension = strtolower(pathinfo($resolvedFile, PATHINFO_EXTENSION));
    $mime = $mimeByExtension[$extension] ?? (mime_content_type($resolvedFile) ?: 'application/octet-stream');
    header('Content-Type: ' . $mime);
    readfile($resolvedFile);
    return true;
}

// Missing file-like or /assets/ requests are real 404s, never the HTML shell.
if (preg_match('/\.[a-zA-Z0-9]+$/', $uri) || str_contains($uri, '/assets/')) {
    http_response_code(404);
    echo '404 Not Found';
    return true;
}

// Extensionless client route: hand it to the app shell (SPA fallback).
header('Content-Type: text/html; charset=UTF-8');
readfile($root . '/index.html');
return true;
