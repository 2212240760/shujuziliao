const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
(async () => {
  const SQL = await initSqlJs();
  const dbPath = path.join(__dirname, '..', 'server', 'database', 'data.db');
  const buf = fs.readFileSync(dbPath);
  const db = new SQL.Database(buf);
  const stmt = db.prepare('SELECT id, username, real_name, role FROM users');
  stmt.bind();
  const users = [];
  while (stmt.step()) users.push(stmt.getAsObject());
  stmt.free();
  console.log('\n===== data.db users 表当前数据 =====');
  console.log(JSON.stringify(users, null, 2));
  const yanming = users.find(u => u.username === 'yanming');
  console.log('\nyanming real_name 长度:', yanming?.real_name?.length, '值:', JSON.stringify(yanming?.real_name));
})();
