const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const UP = path.join(__dirname, '..', 'server', 'uploads');

const targets = [
  { fn: '1786416130559_315dc28f69e4e66b.xlsx', name: '路由器配置指导书V7' },
  { fn: '1786416130205_344472146cf42bd8.xlsx', name: '德宏州全量酒店宽带' },
];

for (const t of targets) {
  console.log('\n========================================');
  console.log('解析文件: ' + t.name + ' (' + t.fn + ')');
  const fp = path.join(UP, t.fn);
  if (!fs.existsSync(fp)) { console.log('  ❌文件不存在'); continue; }
  try {
    const buf = fs.readFileSync(fp);
    console.log('  size=' + buf.length + '  head=' + buf.slice(0,4).toString('hex').toUpperCase());
    const wb = XLSX.read(buf, { type: 'buffer' });
    console.log('  SheetNames:', wb.SheetNames.join(','));
    for (const sn of wb.SheetNames.slice(0, 3)) {
      const ws = wb.Sheets[sn];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      console.log('  [' + sn + '] 行数=' + aoa.length + ' 列数=' + (aoa[0]?aoa[0].length:0));
      if (aoa.length > 0) {
        console.log('    表头:', JSON.stringify(aoa[0].slice(0,10)));
        if (aoa.length > 1) console.log('    第2行:', JSON.stringify(aoa[1].slice(0,10)));
        if (aoa.length > 2) console.log('    第3行:', JSON.stringify(aoa[2].slice(0,10)));
      }
    }
  } catch (e) {
    console.log('  ❌XLSX解析失败:', e.message);
    console.log('  Stack:', e.stack.split('\n').slice(0,3).join('\n'));
  }
}
