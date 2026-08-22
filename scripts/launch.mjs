/**
 * One-step NodePad launch (Node runtime).
 * Serves the repo root as static files and opens the default browser.
 *
 * Usage:
 *   node scripts/launch.mjs
 *   node scripts/launch.mjs --port 5513
 *   NODEPAD_PORT=5513 NODEPAD_NO_BROWSER=1 node scripts/launch.mjs
 *
 * Env / flags:
 *   NODEPAD_PORT / --port  Preferred port (default 5513, not 8080).
 *                          Tries the next ports if busy.
 *   NODEPAD_NO_BROWSER     If set, do not open a browser (for automated checks).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
/** Default away from 8080 so a local Ollama (or other) server can keep that port. */
const DEFAULT_PORT = 5513;
const NO_BROWSER = Boolean(process.env.NODEPAD_NO_BROWSER);
const MAX_PORT_TRIES = 20;

function parsePreferredPort(argv = process.argv.slice(2), env = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
    }
    if (arg.startsWith('--port=')) {
      const n = Number(arg.slice('--port='.length));
      if (Number.isInteger(n) && n > 0 && n < 65536) return n;
    }
  }
  const positional = argv.find((a) => /^\d+$/.test(a));
  if (positional) {
    const n = Number(positional);
    if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  }
  if (env.NODEPAD_PORT) {
    const n = Number(env.NODEPAD_PORT);
    if (Number.isInteger(n) && n > 0 && n < 65536) return n;
  }
  return DEFAULT_PORT;
}

const PREFERRED_PORT = parsePreferredPort();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

export const MISSING_RUNTIME_MESSAGE = [
  'NodePad launch failed: no suitable runtime found.',
  '',
  'Install one of:',
  '  - Node.js  (https://nodejs.org)  then re-run launch',
  '  - Python 3 (https://www.python.org) then re-run launch',
  '',
  'Or serve manually from the repo root:',
  '  python -m http.server 5513',
  '  then open http://localhost:5513 in your browser'
].join('\n');

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME[ext] || 'application/octet-stream';
}

function safeJoin(root, urlPath) {
  const decoded = decodeURIComponent((urlPath || '/').split('?')[0]);
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(root, rel);
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

function createStaticServer(root) {
  return http.createServer((req, res) => {
    const target = safeJoin(root, req.url || '/');
    if (!target) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(target, (err, stat) => {
      let filePath = target;
      if (!err && stat.isDirectory()) {
        filePath = path.join(target, 'index.html');
      } else if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      fs.readFile(filePath, (readErr, data) => {
        if (readErr) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': contentType(filePath),
          'Cache-Control': 'no-cache'
        });
        res.end(data);
      });
    });
  });
}

function openDefaultBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore'
    }).unref();
    return;
  }
  if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
}

function listenWithFallback(server, startPort) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    let tries = 0;

    const tryListen = () => {
      const onError = (err) => {
        server.off('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && tries < MAX_PORT_TRIES) {
          tries += 1;
          port += 1;
          tryListen();
          return;
        }
        reject(err);
      };

      const onListening = () => {
        server.off('error', onError);
        resolve(port);
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };

    tryListen();
  });
}

export async function startLaunch({
  root = ROOT,
  preferredPort = PREFERRED_PORT,
  openBrowser = !NO_BROWSER,
  log = console
} = {}) {
  if (!fs.existsSync(path.join(root, 'index.html'))) {
    const msg =
      'NodePad launch failed: index.html not found in app root.\n' +
      `Expected: ${path.join(root, 'index.html')}`;
    log.error(msg);
    const err = new Error(msg);
    err.code = 'NO_INDEX';
    throw err;
  }

  const server = createStaticServer(root);

  let port;
  try {
    port = await listenWithFallback(server, preferredPort);
  } catch (err) {
    const msg =
      'NodePad launch failed: could not bind a local port.\n' +
      `Tried from port ${preferredPort}. ${err && err.message ? err.message : err}`;
    log.error(msg);
    throw err;
  }

  const url = `http://127.0.0.1:${port}/`;
  log.log('');
  log.log(`NodePad is running at ${url}`);
  log.log('Leave this terminal open while you use the app.');
  log.log('When you are done, press Ctrl+C here to stop the server.');
  log.log('(Closing the browser tab does not stop the server.)');
  log.log('');

  if (openBrowser) {
    try {
      openDefaultBrowser(url);
    } catch (err) {
      log.error(
        'Server is up, but the default browser could not be opened automatically.'
      );
      log.error(`Open this URL manually: ${url}`);
      if (err && err.message) log.error(String(err.message));
    }
  }

  return { server, port, url };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  startLaunch()
    .then(({ server }) => {
      const shutdown = () => {
        console.log('\nServer stopped. You can close this window.');
        server.close(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch(() => {
      process.exitCode = 1;
    });
}
