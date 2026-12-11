/* Local review server. Does not modify or deploy the production application.
   Usage: node scripts/preview-v722.mjs
   Keep credentials and real financial records out of this preview. */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.FI_PREVIEW_PORT || 4174);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid preview port');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon' };
const policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'";
const server = http.createServer(async (req, res) => {
  const send = (status, type, body) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store',
      'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (!['GET', 'HEAD'].includes(req.method)) return send(405, 'text/plain', 'Read-only preview');
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname.startsWith('/api/')) return send(200, mime['.json'], JSON.stringify({ok:false, offline:true, error:'Local preview only'}));
  if (url.pathname === '/cloud-config.js') return send(200, mime['.js'], '/* Cloud disabled in local preview. */');
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^(?:index\.html|manifest\.webmanifest|(?:styles|scripts)\/[a-zA-Z0-9_.-]+\.(?:css|js)|assets\/icons\/[a-zA-Z0-9_.-]+\.(?:png|svg|ico))$/.test(rel))
    return send(404, 'text/plain', 'Not available in local preview');
  try {
    const file = path.join(root, rel);
    const resolved = await fs.realpath(file);
    if (!resolved.startsWith(root + path.sep)) return send(403, 'text/plain', 'Forbidden');
    let content = await fs.readFile(resolved);
    if (rel === 'index.html') {
      const html = content.toString('utf8');
      if (!html.includes('</head>')) return send(500, 'text/plain', 'Preview insertion point missing');
      content = html.includes('id="fiV722PreviewTheme"') ? html : html.replace('</head>', '<link id="fiV722PreviewTheme" rel="stylesheet" href="./styles/fi-v722-preview.css"><script defer src="./scripts/fi-v722-preview-visuals.js"></script><script defer src="./scripts/fi-v722-preview-search.js"></script><script defer src="./scripts/fi-v722-preview-analysis.js"></script><script defer src="./scripts/fi-v722-preview-headings.js"></script></head>');
    }
    send(200, mime[path.extname(file)] || 'application/octet-stream', content);
  } catch {
    send(404, 'text/plain', 'Not found');
  }
});
server.listen(port, '127.0.0.1', () => console.log('FI local design preview: http://127.0.0.1:' + server.address().port));
