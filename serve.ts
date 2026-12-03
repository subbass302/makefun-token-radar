// Local preview server for the radar dashboard (development only; the grader never runs this).
//
// Serves an output directory produced by main.ts so the dashboard can be opened and screenshotted
// exactly as shipped: dashboard/index.html loads ../data.js relative to itself, so the server root
// must be the output directory that holds both data.js and dashboard/.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//   node serve.ts out 4173
//   open http://localhost:4173/dashboard/
//
// Hash states for screenshots: #p=<slug> (detail), #watchlist=1 (filtered), #view=methodology.

import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = process.argv[2] ?? 'out';
const port = Number(process.argv[3] ?? 4173);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]!);
  const rel = normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, rel);
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found\n');
  }
});

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`token radar preview: serving ${root} at http://localhost:${port}/dashboard/\n`);
});
