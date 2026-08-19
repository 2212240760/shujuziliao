try {
  const url = process.env.PING_URL || 'http://localhost:8080/index.html';
  const http = require('http');
  http.get(url, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const buf = Buffer.concat(chunks);
      console.log('STATUS=' + res.statusCode);
      for (const k of Object.keys(res.headers)) {
        if (['content-length','content-type','last-modified','cache-control'].includes(k.toLowerCase())) {
          console.log(k + '=' + res.headers[k]);
        }
      }
      console.log('BODY_BYTES=' + buf.length);
      console.log('HEAD_400=' + buf.slice(0, 400).toString('utf8').replace(/\s+/g, ' '));
    });
  }).on('error', (e) => {
    console.error('HTTP ERR:', e.message);
    process.exit(1);
  });
} catch (e) {
  console.error('ERR:', e.message);
  process.exit(1);
}
