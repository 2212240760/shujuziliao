const http = require('http');
const fs = require('fs');
const path = require('path');
const PORT_TRY = [8080, 8081, 8082];
const root = __dirname;
const nodeModules = path.resolve(__dirname, '..', 'node_modules');
const vendorMap = {
  '/vendor/vue.js':       path.join(nodeModules, 'vue', 'dist', 'vue.global.prod.js'),
  '/vendor/element.js':   path.join(nodeModules, 'element-plus', 'dist', 'index.full.min.js'),
  '/vendor/icons.js':     path.join(nodeModules, '@element-plus', 'icons-vue', 'dist', 'index.iife.min.js'),
  '/vendor/element.css':  path.join(nodeModules, 'element-plus', 'dist', 'index.css')
};
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json'
};
function send(res, status, body, extra = {}) {
  res.writeHead(status, Object.assign({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, extra));
  res.end(body);
}
function start(port) {
  const server = http.createServer((req, res) => {
    try {
      let url = decodeURIComponent((req.url || '/').split('?')[0]);
      if (vendorMap[url]) {
        const vp = vendorMap[url];
        if (!fs.existsSync(vp) || !fs.statSync(vp).isFile()) {
          return send(res, 404, 'Not Found (vendor): ' + url, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        const ext = path.extname(vp).toLowerCase();
        const type = mime[ext] || 'application/octet-stream';
        const stat = fs.statSync(vp);
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Length': stat.size,
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        });
        fs.createReadStream(vp).pipe(res);
        return;
      }
      if (url === '/') url = '/index.html';
      const filePath = path.normalize(path.join(root, url));
      if (!filePath.startsWith(root)) return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return send(res, 404, 'Not Found: ' + url, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      const ext = path.extname(filePath).toLowerCase();
      const type = mime[ext] || 'application/octet-stream';
      const stat = fs.statSync(filePath);
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      fs.createReadStream(filePath).pipe(res);
    } catch (e) {
      send(res, 500, 'Server Error: ' + String(e.message || e), { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  });
  server.on('error', (e) => {
    if (e && e.code === 'EADDRINUSE') {
      console.log('[standalone] 端口 ' + port + ' 占用，尝试下一个...');
    } else {
      console.error('[standalone] 启动错误：' + String(e.message || e));
      process.exit(1);
    }
  });
  server.listen(port, () => {
    console.log('========================================');
    console.log('  单机版（IndexedDB 纯前端）启动成功');
    console.log('  地址: http://localhost:' + port + '/');
    console.log('  根目录: ' + root);
    console.log('  关闭: Ctrl + C');
    console.log('========================================');
  });
}
for (const p of PORT_TRY) start(p);
