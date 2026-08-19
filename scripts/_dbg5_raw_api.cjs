const http = require('http');
const UP = 'C:\\Users\\22122\\.trae\\mcps\\s_A数据资料整理-7126174b\\solo_agent\\integrated_browser';
const ids = [13, 15, 18, 3];
const names = { 13:'路由器V7.xlsx', 15:'云南V1.1.docx', 18:'BRAS.png', 3:'德宏宽带.xlsx' };

(async () => {
  for (const id of ids) {
    const url = `http://localhost:3000/api/files/${id}/raw`;
    console.log('\n===== GET ' + url + ' (' + names[id] + ') =====');
    await new Promise((resolve) => {
      http.get(url, (res) => {
        console.log('  status:', res.statusCode, res.statusMessage);
        console.log('  content-type:', res.headers['content-type']);
        console.log('  content-length:', res.headers['content-length']);
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          console.log('  total bytes received:', buf.length);
          console.log('  head 16 hex:', buf.slice(0,16).toString('hex').toUpperCase());
          if (res.statusCode !== 200) {
            console.log('  body text (first 300 chars):', buf.toString('utf8',0,300));
          }
          resolve();
        });
      }).on('error', (e) => { console.log('  ❌Error:', e.message); resolve(); });
    });
  }
})();
