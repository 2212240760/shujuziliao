/* ============================================================
 * 一键大扫除 + 重迁 + 验证
 * 1) DELETE files * + file_categories 非默认 5 条清理
 * 2) 清 server/uploads/* (保留 folder_* 结构里的大文件内容不浪费空间，
 *    但 folder_ 开头目录下的文件清掉或保留？这里全部重迁也会重新生成
 *    folder_${timestamp}_xxx 新目录，老的 folder_ 直接删省空间)
 * 3) 重新 require(apply-migration.js main) ? 太麻烦，直接 child_process 调
 * ============================================================ */
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const initSqlJs = require('sql.js');

const ROOT = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT, 'server', 'database', 'data.db');
const UP = path.join(ROOT, 'server', 'uploads');

(async () => {
  console.log('\n============== [1/4] 大扫除：data.db files/file_categories 清理 ==============');
  const SQL = await initSqlJs();
  const buf = fs.readFileSync(DB_PATH);
  const db = new SQL.Database(new Uint8Array(buf));

  const oldFiles = db.exec('SELECT COUNT(*) FROM files')[0].values[0][0];
  const oldCats  = db.exec('SELECT COUNT(*) FROM file_categories')[0].values[0][0];
  console.log(`  清理前：files=${oldFiles} 条，file_categories=${oldCats} 条`);

  db.exec('DELETE FROM files');
  db.exec("DELETE FROM file_categories WHERE name NOT IN ('文字笔记','合同文件','财务报表','项目资料','行政文档')");
  db.exec('DELETE FROM sqlite_sequence WHERE name IN ("files")');

  const afterBuf = db.export();
  const afterNodeBuf = Buffer.from(afterBuf, afterBuf.buffer, afterBuf.byteOffset, afterBuf.byteLength);
  const tmp = DB_PATH + '.tmp';
  fs.writeFileSync(tmp, afterNodeBuf);
  fs.renameSync(tmp, DB_PATH);

  const check1 = new SQL.Database(new Uint8Array(fs.readFileSync(DB_PATH)));
  console.log(`  清理后：files=${check1.exec('SELECT COUNT(*) FROM files')[0].values[0][0]} 条，file_categories=${check1.exec('SELECT COUNT(*) FROM file_categories')[0].values[0][0]} 条（保留默认 5 条）`);

  console.log('\n============== [2/4] 大扫除：server/uploads/* 清理 ==============');
  if (fs.existsSync(UP)) {
    const items = fs.readdirSync(UP, { withFileTypes: true });
    let removed = 0, keptDirs = 0;
    for (const it of items) {
      const full = path.join(UP, it.name);
      try {
        if (it.isDirectory()) {
          fs.rmSync(full, { recursive: true, force: true }); removed++;
        } else {
          fs.unlinkSync(full); removed++;
        }
      } catch (e) {
        console.log('  ⚠️  无法删除 ' + it.name + ' : ' + e.message);
      }
    }
    console.log(`  删除旧散列/旧目录：${removed} 项`);
  } else {
    fs.mkdirSync(UP, { recursive: true });
    console.log('  uploads 目录不存在，已新建');
  }

  console.log('\n============== [3/4] 重跑：node scripts/apply-migration.js ==============');
  try {
    const out = execSync('node scripts/apply-migration.js', {
      cwd: ROOT,
      stdio: 'inherit',
      encoding: 'utf8'
    });
  } catch (e) {
    // apply-migration 即使 skipBig 也 exit=0，只有 fail 才 exit=3 / 其他 9
    if (e.status === 3) console.log('\n[W] apply-migration 有失败条目但继续');
    else { console.error('\n[X] apply-migration 异常退出:', e.status, e.message); process.exit(e.status||9); }
  }

  console.log('\n============== [4/4] 结果验证：files 表 + 关键文件散列 magic bytes ==============');
  const SQL2 = await initSqlJs();
  const db2Buf = fs.readFileSync(DB_PATH);
  const db2 = new SQL2.Database(new Uint8Array(db2Buf));
  const fc = db2.exec('SELECT id, name FROM file_categories ORDER BY id');
  console.log('  file_categories:');
  fc[0].values.forEach(r => console.log('    #'+r[0]+' '+r[1]));

  const fr = db2.exec('SELECT id, original_name, category_id, file_size, file_name, file_type, is_folder FROM files ORDER BY id');
  console.log('\n  files ('+fr[0].values.length+' 条):');
  const cols = fr[0].columns;
  const keys = [];
  fr[0].values.forEach(r => {
    const o = {}; cols.forEach((c,i)=>o[c]=r[i]);
    const name = String(o.original_name);
    const garbled = /[ÃÂÄÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ]/.test(name) || /[åæä¸­å›½å®‰]/.test(name);
    const tag = o.is_folder?'[DIR]':'[FILE]';
    console.log('    '+(garbled?'⚠️乱码 ':'✅OK   ')+'#'+String(o.id).padStart(2)+' '+tag+' cat='+o.category_id+'  '+name+'  ('+(o.file_size/1024).toFixed(2)+'KB)');
    if (name.includes('BRAS')||name.includes('路由器')||name.includes('云南移动')||name.includes('德宏')||name.includes('亿比')||name.endsWith('.png')||name.endsWith('.xlsx')||name.endsWith('.docx')||name.endsWith('.zip')) keys.push(o);
  });

  console.log('\n  关键散列文件 magic bytes：');
  for (const f of keys) {
    if (!f.file_name || f.is_folder) {
      console.log('    '+f.original_name+' (folder / no hash, skip)'); continue;
    }
    // apply-migration 里普通文件直接写 UPLOAD_DIR/fname，没子目录
    const cand = [
      path.join(UP, String(f.file_name)),
      path.join(UP, String(f.file_name).slice(0,2), String(f.file_name))
    ];
    const fp = cand.find(p => fs.existsSync(p));
    if (!fp) { console.log('    ❌不存在 '+f.original_name+'  tried='+cand[0]); continue; }
    const b = fs.readFileSync(fp);
    const h = b.slice(0, 16).toString('hex').toUpperCase();
    let ok='❌损坏';
    if (h.startsWith('89504E47')) ok='✅PNG ';
    else if (h.startsWith('504B0304') || h.startsWith('504B0506')) ok='✅ZIP ';
    else if (b.length === 0) ok='🟡0B  ';
    else if (/^[\x00-\x7F]{16,}$/.test(b.slice(0,64).toString())) ok='✅TXT ';
    console.log('    '+ok+' '+f.original_name+'  size='+b.length+'B  head='+h);
  }
  console.log('\n✅ 大扫除 + 重迁 + 验证完成\n');
})().catch(e => { console.error('[FATAL]', e.message); console.error(e.stack); process.exit(9); });
