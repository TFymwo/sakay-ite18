import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const apiPort = Number(process.env.SAKAY_INTERNAL_API_PORT || 4400);
const webPort = Number(process.env.SAKAY_INTERNAL_WEB_PORT || 4300);
const publicPort = Number(process.env.PORT || 4180);
const env = { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1' };
delete env.TRUST_PROXY_HOPS;
const backend = spawn(process.execPath, ['dist/main.js'], {
  cwd: root + 'backend', env: { ...env, PORT: String(apiPort) }, stdio: 'inherit'
});
const website = spawn(process.execPath, ['.output/server/index.mjs'], {
  cwd: root + 'sakay/sakay/website', env: {
    ...env, NITRO_HOST: '127.0.0.1', NITRO_PORT: String(webPort), SAKAY_API_URL: 'http://127.0.0.1:' + apiPort + '/api'
  }, stdio: 'inherit'
});

const hopByHop = ['connection','proxy-connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade'];
function sanitize(headers) {
  const result = { ...headers };
  for (const name of [...hopByHop, ...String(result.connection || '').toLowerCase().split(',').map(value => value.trim())]) delete result[name];
  return result;
}

const gateway = http.createServer((req,res) => {
  const target = req.url || '/';
  if (!target.startsWith('/') || target.startsWith('//')) {
    res.writeHead(400).end();
    return;
  }
  const pathname = target.split('?')[0];
  const upstreamPort = pathname === '/api' || pathname.startsWith('/api/') ? apiPort : webPort;
  const headers = sanitize(req.headers);
  for (const name of Object.keys(headers)) {
    if (name === 'forwarded' || name.startsWith('x-forwarded-')) delete headers[name];
  }
  const upstream = http.request({ hostname: '127.0.0.1', port: upstreamPort, method: req.method, path: target, headers }, result => {
    res.writeHead(result.statusCode || 502, sanitize(result.headers));
    result.pipe(res);
  });
  upstream.setTimeout(30_000, () => upstream.destroy());
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' }).end('{"message":"Sakay is starting. Try again shortly."}');
    else res.destroy();
  });
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
});
gateway.listen(publicPort, process.env.SAKAY_GATEWAY_HOST || '127.0.0.1',
  () => console.log('Sakay gateway listening on ' + publicPort));

let closing = false;
function stop(code) {
  if (closing) return;
  closing = true;
  gateway.close();
  if (!backend.killed) backend.kill();
  if (!website.killed) website.kill();
  process.exitCode = code;
}
for (const processChild of [backend, website]) {
  processChild.on('error', error => { console.error(error.message); stop(1); });
  processChild.on('exit', code => stop(code || 1));
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

