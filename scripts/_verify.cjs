const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const ROOT = process.cwd();
(async () => {
  const SQL = await initSqlJs();
  const dbBuf = fs.readFileSync(path.join(ROOT, 'server', 'database', 'data.db'));
  const db = new SQL.Database(dbBuf);
  const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
  console.log('=== 表 ===', tables[0]?.values.map(r=>r[0]));
  if (tables[0]?.values.find(r=>r[0]==='categories')) {
    const cats = db.exec('SELECT id, name FROM categories ORDER BY id');
    console.log('=== categories ===');
    cats[0].values.forEach(r => console.log('  #'+r[0]+'  '+r[1]));
  } else console.log('⚠️  没有 categories 表！');
  console.log('\n=== files '+ (db.exec('SELECT COUNT(*) FROM files')[0].values[0][0]) +' 条 ===');
  const rows = db.exec('SELECT id, original_name, category_id, file_size, file_name, file_type, is_folder FROM files ORDER BY id');
  const cols = rows[0].columns;
  const keyFiles = [];
  rows[0].values.forEach(r => {
    const obj = {}; cols.forEach((c,i)=>obj[c]=r[i]);
    const name = String(obj.original_name||'');
    const isGarbled = /[ÃÂÄÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ]/.test(name) || name.includes('å') || name.includes('æ') || name.includes('ä');
    const hit = name.includes('BRAS') || name.includes('路由器') || name.includes('云南移动') || name.includes('德宏') || name.includes('亿比国') || name.includes('国安防');
    const tag = obj.is_folder?'[DIR]':'[FILE]';
    console.log((isGarbled?'⚠️乱码 ':'✅OK   ')+'#'+String(obj.id).padStart(2)+' '+tag+' cat='+String(obj.category_id).padStart(2)+' '+name+'  ('+(obj.file_size/1024).toFixed(2)+'KB)  hash='+String(obj.file_name||'').slice(0,16));
    if (hit || name.includes('.png')||name.includes('.xlsx')||name.includes('.docx')) keyFiles.push(obj);
  });
  console.log('\n=== 关键文件散列 magic bytes ===');
  const UP = path.join(ROOT, 'server', 'uploads');
  keyFiles.forEach(f => {
    if (!f.file_name) { console.log('  (无散列) '+f.original_name); return; }
    const fp = path.join(UP, String(f.file_name).slice(0,2), String(f.file_name));
    if (!fs.existsSync(fp)) { console.log('  ❌不存在 '+f.original_name+'  '+fp); return; }
    const buf = fs.readFileSync(fp);
    const head = buf.slice(0, Math.min(16, buf.length)).toString('hex').toUpperCase();
    let ok='❌损坏';
    if (head.startsWith('89504E47')) ok='✅PNG ';
    else if (head.startsWith('504B0304')) ok='✅ZIP ';
    else if (buf.length === 0) ok='🟡0B  ';
    else if (/^[\x00-\x7F]{16,}$/.test(buf.slice(0,32).toString())) ok='✅TXT ';
    console.log('  '+ok+' '+f.original_name+'  前16B='+head+'  size='+buf.length+'B');
  });
})();
