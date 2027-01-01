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
 * the same contract as public/.htaccess, including its security/cache
 * headers. For the root build (npm run build) there is no prefix: start it
 * with SMOKE_BASE_PREFIX=/ so non-prefixed paths are not refused.
 */

// Security headers mirroring public/.htaccess (keep the two in sync;
// site.test.ts pins the .htaccess CSP against the build meta CSP).
function sendSecurityHeaders(): void
{
    header_remove('X-Powered-By');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), serial=(), midi=(), screen-wake-lock=(), xr-spatial-tracking=()');
    header('X-Permitted-Cross-Domain-Policies: none');
    header('Cross-Origin-Opener-Policy: same-origin');
    header('Cross-Origin-Resource-Policy: same-origin');
    header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; style-src-elem 'self'; font-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'self'; worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self';");
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
    }
}

function fail(int $status, string $message): bool
{
    http_response_code($status);
    if ($status >= 400) {
        // Mirror the .htaccess rule: error responses are never cached.
        header('Cache-Control: no-store');
    }
    header('Content-Type: text/plain; charset=UTF-8');
    echo $message;
    return true;
}

sendSecurityHeaders();

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
    return fail(403, '403 Forbidden');
}

$root = realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__);
// rawurldecode, not urldecode: '+' in a path segment is a literal plus,
// not a space (only query strings encode space as '+').
$uri = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/');
// Windows treats backslash as a separator: normalize before any checks so
// /..\.env style paths cannot evade the dotfile rule below.
$uri = str_replace('\\', '/', $uri);

if ($root === false || str_contains($uri, "\0")) {
    return fail(400, '400 Bad Request');
}

// Deployment prefix to strip (default /draft/ for the shared-hosting
// build). Override with SMOKE_BASE_PREFIX=/custom for other VITE_BASE
// subdirectories; '/' or '' disables stripping (root build).
$prefixEnv = getenv('SMOKE_BASE_PREFIX');
$prefix = $prefixEnv === false ? '/draft' : $prefixEnv;
$prefix = '/' . trim($prefix, '/');
if ($prefix !== '/') {
    if ($uri === $prefix) {
        // /draft -> /draft/ (mod_dir does this in production), query kept.
        $query = $_SERVER['QUERY_STRING'] ?? '';
        http_response_code(301);
        header('Location: ' . $prefix . '/' . ($query !== '' ? '?' . $query : ''));
        return true;
    }
    if (!str_starts_with($uri, $prefix . '/')) {
        // Outside the deployment prefix nothing exists in production
        // either; answering with the shell would mask broken links.
        return fail(404, '404 Not Found');
    }
    $uri = '/' . substr($uri, strlen($prefix) + 1);
}

// Block dotfile probing (e.g. .htaccess, .git, .env), mirroring .htaccess,
// with the same single exception for .well-known/ (security.txt).
if (
    preg_match('#(^|/)\.(?!well-known(/|$))#', $uri) ||
    preg_match('/\.(php\d?|phtml|phar|cgi|pl|py|rb|sh|sql|ini|conf|config|ya?ml|toml|lock|md|key|pem|crt|p12|pfx|db|sqlite|dump|orig|save|zip|tar|gz|7z|rar|json|map|old|backup|copy|tmp|temp|swo|dist|example|local|out|err)$/i', $uri) ||
    preg_match('/\.(php\d?|phtml|phar|cgi|pl|py|rb|sh)\./i', $uri) ||
    preg_match('/(\.(bak|swp|log)|~)$/i', $uri)
) {
    return fail(404, '404 Not Found');
}

if ($method === 'OPTIONS') {
    // Apache answers OPTIONS on a missing file-like path with 404, not 200.
    if ((preg_match('/\.[^\/]+$/', $uri) || preg_match('/%2e[^\/?]+$/i', $uri) || str_contains($uri, '/assets/')) && !is_file($root . $uri)) {
        return fail(404, '404 Not Found');
    }
    http_response_code(200);
    header('Allow: GET, HEAD, OPTIONS');
    header('Content-Length: 0');
    return true;
}

$file = $root . $uri;

if (is_dir($file)) {
    $index = rtrim($file, '/') . '/index.html';
    if (!is_file($index)) {
        // A directory without an index is a dead end, never the shell.
        return fail(404, '404 Not Found');
    }
    $file = $index;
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
    // Cache parity with .htaccess: shell revalidates privately, hashed
    // bundles are immutable, unhashed metadata/images cache briefly.
    $basename = basename($resolvedFile);
    if ($basename === 'index.html') {
        header('Cache-Control: private, no-cache, must-revalidate');
    } elseif (preg_match('/-[A-Za-z0-9_-]{8,}\.(js|css|woff2)$/', $basename)) {
        header('Cache-Control: public, max-age=31536000, immutable');
    } elseif (in_array($extension, ['webmanifest', 'txt', 'xml'], true)) {
        header('Cache-Control: public, max-age=3600, must-revalidate');
    } elseif ($basename === 'favicon.ico' || in_array($extension, ['png', 'svg'], true)) {
        header('Cache-Control: public, max-age=604800, must-revalidate');
    }
    header('Content-Length: ' . filesize($resolvedFile));
    if ($method !== 'HEAD') {
        readfile($resolvedFile);
    }
    return true;
}

// Missing file-like or /assets/ requests are real 404s, never the HTML shell.
if (preg_match('/\.[^\/]+$/', $uri) || preg_match('/%2e[^\/\?]+$/i', $uri) || str_contains($uri, '/assets/')) {
    return fail(404, '404 Not Found');
}

// Extensionless client route: hand it to the app shell (SPA fallback).
if (!is_file($root . '/index.html')) {
    return fail(404, '404 Not Found (no index.html in docroot)');
}
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: private, no-cache, must-revalidate');
header('Content-Length: ' . filesize($root . '/index.html'));
if ($method !== 'HEAD') {
    readfile($root . '/index.html');
}
return true;
