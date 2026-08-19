const path = require('path');
const fs = require('fs');
(async () => {
  const UP = path.join(__dirname, '..', 'server', 'uploads');
  const db = require('../server/database/db.js');
  await db.ready();
  console.log('===== 目标文件 =====');
  const patterns = ['路由器配置指导书', '云南移动二级编排', '德宏州全量', 'BRAS双机备份'];
  for (const pat of patterns) {
    const rows = db.prepare(`SELECT id, original_name, file_name, file_type, file_size FROM files WHERE original_name LIKE '%${pat}%' ESCAPE '\\'`).all();
    rows.forEach(r => {
      const fp = path.join(UP, r.file_name);
      let exists='❌MISS', hex='', size=0;
      try { size = fs.statSync(fp).size; exists='✅OK'; const buf=fs.readFileSync(fp); hex=buf.slice(0,20).toString('hex').toUpperCase(); } catch(e){}
      console.log(`#${r.id} [${exists}] ${r.original_name}\n    file_name=${r.file_name}  size=${r.file_size}/${size}  head=${hex}\n`);
    });
  }
})();
