const path = require('path');
const fs = require('fs');
(async () => {
  const UP = path.join(__dirname, '..', 'server', 'uploads');
  const db = require('../server/database/db.js');
  await db.ready();
  console.log('===== [1] files 表中 BRAS 相关行 =====');
  const rows = db.prepare(`SELECT id, original_name, file_name, file_type, storage_mode, file_size, is_text, is_folder FROM files WHERE original_name LIKE '%BRAS%'`).all();
  rows.forEach(r => console.log(JSON.stringify(r, null, 2)));
  if (!rows.length) { console.log('NO ROWS FOUND'); return; }
  const r = rows[0];
  console.log('\n===== [2] 路径存在性检查 =====');
  const cand1 = path.join(UP, r.file_name);
  const cand2 = path.join(UP, (r.file_name||'').slice(0,2), r.file_name);
  const cand3 = path.join(UP, (r.file_name||'').slice(0,1), r.file_name);
  [cand1,cand2,cand3].forEach((p,i)=>{
    try {
      const st = fs.statSync(p);
      const head = fs.readFileSync(p).slice(0,16);
      console.log(`cand${i+1}: EXISTS ✅ size=${st.size} head=${head.toString('hex').toUpperCase()}`);
    } catch (e) { console.log(`cand${i+1}: MISSING ❌ (${p})`); }
  });
  console.log('\n===== [3] raw API 预期 URL =====');
  console.log(`http://localhost:3000/api/files/${r.id}/raw`);
  console.log(`http://localhost:3000/uploads/${encodeURIComponent(r.file_name)}`);
})();
