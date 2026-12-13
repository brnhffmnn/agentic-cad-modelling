import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const LOCALES_DIR = path.join(PUBLIC_DIR, 'locales');
const THREE_DIR = path.join(__dirname, 'node_modules', 'three');
const EXPORTS_DIR = path.join(WORKSPACE_ROOT, 'exports');

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT || 3456);
const MODEL_NAME_RE = /^[a-zA-Z0-9_-]+$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.stl': 'model/stl',
  '.3mf': 'model/3mf',
  '.step': 'application/step',
  '.stp': 'application/step',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function runCadCli(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('uv', ['run', 'python', 'scripts/cad_cli.py', ...args], {
      cwd: WORKSPACE_ROOT,
      shell: false,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

async function readBodyJson(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 1024) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

async function serveFile(res, baseDir, relPath, download = false) {
  const safePath = path.resolve(baseDir, relPath);
  const normalizedBase = path.resolve(baseDir) + path.sep;
  if (safePath !== path.resolve(baseDir) && !safePath.startsWith(normalizedBase)) {
    sendJson(res, 403, { error: 'Access denied' });
    return;
  }

  let stat;
  try {
    stat = await fs.stat(safePath);
  } catch {
    sendJson(res, 404, { error: 'File not found' });
    return;
  }

  if (!stat.isFile()) {
    sendJson(res, 404, { error: 'Not a file' });
    return;
  }

  const ext = path.extname(safePath).toLowerCase();
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
  };
  if (download) {
    headers['Content-Disposition'] = `attachment; filename="${path.basename(safePath)}"`;
  }
  const content = await fs.readFile(safePath);
  res.writeHead(200, headers);
  res.end(content);
}

async function readMetaSafe(modelName, suffix = '') {
  const metaPath = path.join(EXPORTS_DIR, modelName, `${modelName}${suffix}.meta.json`);
  try {
    const raw = await fs.readFile(metaPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readLocalesInfo() {
  const available = [];
  let defaultLocale = process.env.CAD_VIEWER_LANG || 'en';

  try {
    const cfgRaw = await fs.readFile(path.join(LOCALES_DIR, 'config.json'), 'utf8');
    const cfg = JSON.parse(cfgRaw);
    if (cfg && typeof cfg.defaultLocale === 'string' && cfg.defaultLocale.trim()) {
      defaultLocale = cfg.defaultLocale.trim().toLowerCase();
    }
  } catch {
    // No config.json present; keep env or default 'en'
  }

  try {
    const entries = await fs.readdir(LOCALES_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json') || entry.name === 'config.json') {
        continue;
      }
      const code = entry.name.slice(0, -'.json'.length).toLowerCase();
      let label = code.toUpperCase();
      try {
        const dict = JSON.parse(await fs.readFile(path.join(LOCALES_DIR, entry.name), 'utf8'));
        if (dict?._meta?.label) {
          label = String(dict._meta.label);
        }
      } catch {
        // Fallback to code label
      }
      available.push({ code, label });
    }
  } catch {
    // Ignore missing locales dir
  }

  available.sort((a, b) => {
    if (a.code === 'en') return -1;
    if (b.code === 'en') return 1;
    return a.code.localeCompare(b.code);
  });

  if (!available.some((item) => item.code === defaultLocale)) {
    defaultLocale = available.some((item) => item.code === 'en') ? 'en' : (available[0]?.code || 'en');
  }

  return { defaultLocale, available };
}

function buildCliArgs(body, withProgress = false) {
  const modelName = String(body.model || '');
  const args = [
    'build',
    modelName,
    '--params-json',
    JSON.stringify(body.params || {}),
    '--json',
  ];
  if (body.assembly === true) {
    args.push('--assembly', '--formats', 'glb');
  }
  if (withProgress) {
    args.push('--progress');
  }
  return args;
}

function parseProgressLine(line) {
  const mKey = line.match(/^\[PROGRESS\]\s+(\d+)\s+([a-z0-9_]+)\s+(.*)$/);
  if (mKey) {
    return {
      type: 'progress',
      percent: Number(mKey[1]),
      stageKey: mKey[2],
      message: mKey[3].trim(),
    };
  }
  const mSimple = line.match(/^\[PROGRESS\]\s+(\d+)\s+(.*)$/);
  if (mSimple) {
    return {
      type: 'progress',
      percent: Number(mSimple[1]),
      stageKey: null,
      message: mSimple[2].trim(),
    };
  }
  return null;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/locales') {
      const info = await readLocalesInfo();
      sendJson(res, 200, info);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/models') {
      const result = await runCadCli(['list', '--json', '--with-schema']);
      if (result.code !== 0) {
        sendJson(res, 500, { error: result.stderr || 'Failed to list models' });
        return;
      }
      const models = JSON.parse(result.stdout || '[]');
      const enriched = await Promise.all(
        models.map(async (m) => {
          const meta = await readMetaSafe(m.name);
          const assemblyMeta = await readMetaSafe(m.name, '.assembly');
          return { ...m, meta, assemblyMeta };
        })
      );
      sendJson(res, 200, { models: enriched });
      return;
    }

    const schemaMatch = pathname.match(/^\/api\/models\/([a-zA-Z0-9_-]+)\/schema$/);
    if (req.method === 'GET' && schemaMatch) {
      const modelName = schemaMatch[1];
      const result = await runCadCli(['schema', modelName]);
      if (result.code !== 0) {
        sendJson(res, 404, { error: result.stderr || 'Schema not found' });
        return;
      }
      const schemaData = JSON.parse(result.stdout);
      const meta = await readMetaSafe(modelName);
      const assemblyMeta = await readMetaSafe(modelName, '.assembly');
      sendJson(res, 200, { ...schemaData, meta, assemblyMeta });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/build-stream') {
      const body = await readBodyJson(req);
      const modelName = String(body.model || '');
      if (!MODEL_NAME_RE.test(modelName)) {
        sendJson(res, 400, { error: 'Invalid model name' });
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      });

      const writeEvent = (obj) => {
        if (!res.writableEnded) {
          res.write(`${JSON.stringify(obj)}\n`);
        }
      };

      writeEvent({
        type: 'progress',
        percent: 5,
        stageKey: 'start_worker',
        message: 'Starting Python CAD worker...',
      });

      const args = buildCliArgs(body, true);
      const child = spawn('uv', ['run', 'python', 'scripts/cad_cli.py', ...args], {
        cwd: WORKSPACE_ROOT,
        shell: false,
        windowsHide: true,
      });

      let stdout = '';
      let stderrBuf = '';
      let otherStderr = '';
      let finished = false;

      res.on('close', () => {
        if (!finished) {
          child.kill();
        }
      });

      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });

      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8');
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop() || '';
        for (const line of lines) {
          const evt = parseProgressLine(line);
          if (evt) {
            writeEvent(evt);
          } else if (line.trim()) {
            otherStderr += `${line}\n`;
          }
        }
      });

      child.on('error', (err) => {
        finished = true;
        writeEvent({ type: 'error', error: err.message });
        res.end();
      });

      child.on('close', (code) => {
        finished = true;
        if (stderrBuf.trim()) {
          const evt = parseProgressLine(stderrBuf);
          if (evt) {
            writeEvent(evt);
          } else {
            otherStderr += `${stderrBuf}\n`;
          }
        }
        try {
          if (!stdout.trim()) {
            writeEvent({
              type: 'error',
              error: otherStderr.trim() || 'Build failed with empty output',
            });
          } else {
            const meta = JSON.parse(stdout);
            writeEvent({ type: 'done', ok: code === 0, meta });
          }
        } catch (err) {
          writeEvent({
            type: 'error',
            error: `Invalid build response: ${err.message}\n${otherStderr}`.trim(),
          });
        }
        res.end();
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/build') {
      const body = await readBodyJson(req);
      const modelName = String(body.model || '');
      if (!MODEL_NAME_RE.test(modelName)) {
        sendJson(res, 400, { error: 'Invalid model name' });
        return;
      }
      const args = buildCliArgs(body, false);
      const result = await runCadCli(args);
      if (!result.stdout.trim()) {
        sendJson(res, 500, {
          error: result.stderr || 'Build failed with empty output',
        });
        return;
      }
      const payload = JSON.parse(result.stdout);
      sendJson(res, result.code === 0 ? 200 : 422, payload);
      return;
    }

    if (req.method === 'GET' && pathname === '/') {
      await serveFile(res, PUBLIC_DIR, 'index.html');
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/public/')) {
      await serveFile(res, PUBLIC_DIR, pathname.slice('/public/'.length));
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/vendor/three/')) {
      await serveFile(res, THREE_DIR, pathname.slice('/vendor/three/'.length));
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/exports/')) {
      const download = url.searchParams.get('download') === '1';
      await serveFile(res, EXPORTS_DIR, pathname.slice('/exports/'.length), download);
      return;
    }

    sendJson(res, 404, { error: 'Route not found' });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`CAD Studio Viewer running at http://${HOST}:${PORT}`);
});
