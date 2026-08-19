const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
(async () => {
  const SQL = await initSqlJs();
  const dbPath = path.join(__dirname, '..', 'server', 'database', 'data.db');
  const buf = fs.readFileSync(dbPath);
  const db = new SQL.Database(buf);
  const tables = ['files', 'file_categories', 'ledger_templates', 'ledger_records', 'operation_logs', 'users'];
  for (const t of tables) {
    try {
      const stmt = db.prepare(`PRAGMA table_info(${t})`);
      stmt.bind();
      const cols = [];
      while (stmt.step()) cols.push(stmt.getAsObject());
      stmt.free();
      console.log(`\n===== ${t} 表结构 =====`);
      cols.forEach(c => console.log(`  ${c.name} (${c.type}) ${c.notnull ? 'NOT NULL' : ''} ${c.pk ? 'PK' : ''}`));
    } catch (e) {
      console.log(`\n===== ${t} 不存在：${e.message} =====`);
    }
  }
})();
