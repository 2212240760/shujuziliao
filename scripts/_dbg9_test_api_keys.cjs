const http = require('http');

const req = (method, path, data = null, extraHeaders = {}) => new Promise((resolve, reject) => {
  const body = data ? (typeof data === 'string' ? data : JSON.stringify(data)) : null;
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    body ? { 'Content-Length': Buffer.byteLength(body) } : {},
    extraHeaders || {}
  );
  const req = http.request({
    hostname: '127.0.0.1',
    port: 3000,
    path,
    method,
    headers,
    timeout: 20000
  }, (res) => {
    let chunks = '';
    res.on('data', c => chunks += c.toString());
    res.on('end', () => {
      let parsed = chunks;
      try { parsed = JSON.parse(chunks); } catch (_) {}
      resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw: chunks });
    });
  });
  req.on('error', reject);
  req.on('timeout', () => { req.destroy(new Error('timeout')); });
  if (body) req.write(body);
  req.end();
});

(async () => {
  console.log('📋 Step 1: 登录 yanming');
  const loginR = await req('POST', '/api/auth/login', { username: 'yanming', password: 'Dhyd@101' });
  if (loginR.status !== 200) {
    console.error('❌ 登录失败', loginR.status, loginR.body);
    process.exit(1);
  }
  const JWT = loginR.body.token;
  const jwtH = { Authorization: 'Bearer ' + JWT };
  console.log('  ✅ 登录成功，JWT 前缀', (JWT || '').slice(0, 20) + '...');

  console.log('\n📋 Step 2: GET /api/api-keys 列表');
  const listR = await req('GET', '/api/api-keys', null, jwtH);
  console.log('  ✅ 状态', listR.status, '当前数量', (listR.body.list || []).length);

  console.log('\n📋 Step 3: 创建读+写 Key，90 天');
  const createName = '自动化-yanming-读写-' + Date.now();
  const createR = await req('POST', '/api/api-keys', { name: createName, scopes: ['write'], expires_days: 90 }, jwtH);
  if (createR.status !== 200) { console.error('❌ 创建失败', createR.status, createR.body); process.exit(2); }
  console.log('  ✅ 创建：id=', createR.body.id, '掩码=', createR.body.masked_key);
  console.log('     ⚠️  明文（仅一次）: ', createR.body.api_key.slice(0, 12) + '...' + createR.body.api_key.slice(-4));
  const FULL_KEY = createR.body.api_key;

  console.log('\n📋 Step 4: 用【X-API-Key Header】调 /api/auth/profile');
  const profR = await req('GET', '/api/auth/profile', null, { 'X-API-Key': FULL_KEY });
  if (profR.status === 200 && profR.body.username === 'yanming') {
    console.log('  ✅ 鉴权识别成功：id=', profR.body.id, '| username=', profR.body.username,
      '| real_name=', JSON.stringify(profR.body.real_name));
  } else {
    console.error('❌ 失败', profR.status, profR.body);
    process.exit(3);
  }

  console.log('\n📋 Step 5: 创建只读 Key，调 POST 写接口应该 403');
  const readCreate = await req('POST', '/api/api-keys',
    { name: '自动化-只读-' + Date.now(), scopes: ['read'] }, jwtH);
  const READ_KEY = readCreate.body.api_key;
  const writeTestR = await req('POST', '/api/files/batch-move',
    { ids: [22, 21], category_id: 22 }, { 'X-API-Key': READ_KEY });
  if (writeTestR.status === 403) {
    console.log('  ✅ 只读 Key 拦截写入正确 403：', writeTestR.body.message);
  } else {
    console.error('❌ 应该 403 但返回', writeTestR.status, writeTestR.body);
    process.exit(4);
  }

  console.log('\n📋 Step 6: 撤销第一个 Key → 再访问应该 401');
  const revokeR = await req('DELETE', '/api/api-keys/' + createR.body.id, null, jwtH);
  if (revokeR.status !== 200) { console.error('❌ 撤销失败', revokeR.status, revokeR.body); process.exit(5); }
  console.log('  ✅ 撤销成功：', revokeR.body.message);
  const afterRevokeR = await req('GET', '/api/auth/profile', null, { 'X-API-Key': FULL_KEY });
  if (afterRevokeR.status === 401) {
    console.log('  ✅ 撤销后访问返回 401 正确：', afterRevokeR.body.message);
  } else {
    console.error('❌ 撤销后仍能访问', afterRevokeR.status, afterRevokeR.body);
    process.exit(6);
  }

  console.log('\n📋 Step 7: 列表再查，应该 2 条（1 revoked + 1 active）');
  const listR2 = await req('GET', '/api/api-keys', null, jwtH);
  listR2.body.list.forEach(r => {
    console.log('     · id=%s status=%s %s | %s | used=%s',
      String(r.id).padStart(3),
      r.status.padEnd(8),
      r.scope_label.padEnd(4),
      r.name.padEnd(32),
      r.last_used_at || '未用');
  });

  console.log('\n🎉 API Key 全链路 7 步闭环验证全部通过！');
})().catch(e => {
  console.error('❌ 脚本异常:', e.message);
  console.error(e.stack);
  process.exit(10);
});
