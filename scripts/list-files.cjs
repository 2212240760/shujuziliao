/* Helper: 查 data.db files 表全量清单 */
(async () => {
  try {
    const path = require('path');
    const mod = require(path.join(process.cwd(), 'server/database/db.js'));
    await mod.ready();
    const db = mod;
    const count = db.prepare('SELECT COUNT(*) c FROM files').get();
    console.log('========== new files list (total ' + (count && count.c) + ') ==========');
    const rows = db.prepare('SELECT id, original_name, file_size, is_text, file_type, category_id, description FROM files ORDER BY id').all();
    const cats = db.prepare('SELECT id,name FROM file_categories').all();
    const catMap = {}; cats.forEach(c => catMap[c.id] = c.name);
    const MB = 1024 * 1024;
    for (const r of rows) {
      const sizeMB = (Number(r.file_size) || 0) / MB;
      let type = r.file_type || 'FILE';
      if (r.is_text) type = 'TEXT';
      const cname = catMap[r.category_id] || 'NO_CAT';
      const desc = (r.description || '').replace(/[\r\n\t]+/g,' ').slice(0,60);
      console.log(r.id + '\t' + type + '\t' + cname + '\t' + sizeMB.toFixed(1) + 'MB\t' + r.original_name + (desc ? (' | ' + desc) : ''));
    }
    console.log('---- categories ----');
    const catCount = db.prepare('SELECT category_id cid, COUNT(*) n FROM files GROUP BY category_id').all();
    for (const cc of catCount) {
      console.log((catMap[cc.cid] || 'ID=' + cc.cid) + '\t' + cc.n);
    }
  } catch (e) {
    console.error('ERR: ' + e.message);
    console.error(e.stack);
    process.exit(1);
  }
})();
