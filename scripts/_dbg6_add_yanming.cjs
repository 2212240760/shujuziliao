const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

(async () => {
  const SQL = await initSqlJs();
  const dbPath = path.join(__dirname, '..', 'server', 'database', 'data.db');
  const buf = fs.readFileSync(dbPath);
  const db = new SQL.Database(buf);

  function save() {
    const data = db.export();
    const buffer = Buffer.from(data, data.buffer, data.byteOffset, data.byteLength);
    fs.writeFileSync(dbPath + '.tmp', buffer);
    try { fs.renameSync(dbPath + '.tmp', dbPath); }
    catch { fs.writeFileSync(dbPath, buffer); }
    console.log('[save] 写入 ' + buffer.length + ' bytes');
  }

  console.log('===== USERS 表现有数据 =====');
  const rows = db.exec('SELECT id, username, real_name, role, created_at, password FROM users');
  const userRows = (rows[0] && rows[0].values) ? rows[0].values : [];
  const cols = (rows[0] && rows[0].columns) ? rows[0].columns : [];
  console.log('  columns:', cols.join(','));
  let exists = false;
  for (const r of userRows) {
    const u = {}; cols.forEach((c,i)=>u[c]=r[i]);
    console.log(`  id=${u.id} username=${u.username} real_name=${u.real_name} role=${u.role} created_at=${u.created_at} pwd_len=${(u.password||'').length}`);
    if (u.username === 'yanming') exists = true;
  }

  console.log('\n===== 生成 yanming bcrypt hash (Dhyd@101) =====');
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync('Dhyd@101', salt);
  console.log('  hash=' + hash);
  console.log('  verify=' + bcrypt.compareSync('Dhyd@101', hash));

  if (exists) {
    console.log('\n⚠️ yanming 已存在，UPDATE password=新哈希, real_name=晏明');
    db.run('UPDATE users SET password=?, real_name=? WHERE username=?', [hash, '晏明', 'yanming']);
  } else {
    console.log('\n✅ yanming 不存在，INSERT 用户 id=?, real_name=晏明, role=admin');
    db.run('INSERT INTO users (username, password, real_name, role, created_at) VALUES (?,?,?,?, datetime(\'now\',\'localtime\'))', ['yanming', hash, '晏明', 'admin']);
  }
  save();

  console.log('\n===== 插入后 USERS 表 =====');
  const r2 = db.exec('SELECT id, username, real_name, role, created_at FROM users');
  const c2 = r2[0].columns;
  for (const r of r2[0].values) { const u={}; c2.forEach((c,i)=>u[c]=r[i]); console.log('  '+JSON.stringify(u)); }

  console.log('\n===== 验证登录：bcrypt compare Dhyd@101 vs 库里存的哈希 =====');
  const one = db.exec(`SELECT password FROM users WHERE username='yanming'`);
  const storedPwd = one[0].values[0][0];
  console.log('  compare=' + bcrypt.compareSync('Dhyd@101', storedPwd));

  db.close();
})().catch(e => { console.error('Fatal:', e); process.exit(1); });
