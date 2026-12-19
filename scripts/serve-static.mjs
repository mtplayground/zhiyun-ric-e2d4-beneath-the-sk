import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.env.PORT || 8080);
const releasePath = path.join(root, 'release.json');

function loadCommit() {
  try {
    const release = JSON.parse(readFileSync(releasePath, 'utf8'));
    if (typeof release.commit === 'string' && release.commit && release.commit !== 'unknown') {
      return release.commit;
    }
  } catch {
    // fall through to the built HTML meta tag
  }

  try {
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    const match = html.match(/<meta\s+name="app-build"\s+content="([^"]+)"/);
    if (match?.[1]) return match[1];
  } catch {
    // no compiled identity available
  }

  return '';
}

const commitSha = loadCommit();

const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function safeFile(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const relative = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) return null;
  return resolved;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/api/health' || url.pathname === '/health' || url.pathname === '/healthz') {
    send(
      res,
      200,
      JSON.stringify({
        ok: true,
        build_sha: commitSha,
        commit_sha: commitSha,
      }),
      { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    );
    return;
  }

  let filePath = safeFile(url.pathname);
  if (!filePath) {
    send(res, 400, 'bad path');
    return;
  }

  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    const fallback = path.join(root, 'index.html');
    if (existsSync(fallback)) {
      send(res, 200, readFileSync(fallback), { 'content-type': 'text/html; charset=utf-8' });
      return;
    }
    send(res, 404, 'not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'content-type': types[ext] || 'application/octet-stream' });
  createReadStream(filePath).pipe(res);
});

server.listen(port, '0.0.0.0', () => {
  process.stdout.write('serving ' + root + ' on ' + port + ' sha=' + commitSha + '\n');
});
