/* ============================================================
 * 后台迁移：单机版 IndexedDB 导出 JSON → 全栈版 (data.db + server/uploads)
 *
 * 使用：
 *   1. 在 8080 页面「文件资料管理」顶部点「💾 导出 IndexedDB JSON(后台迁移)」
 *      把下载的 JSON 文件改名保存为：D:\A数据资料整理\scripts\data.json
 *   2. 在当前目录执行：  node scripts/apply-migration.js
 *   3. 最终输出：OK / 跳过(已存在) / 跳过大文件(占位0B) / 失败明细
 * ============================================================ */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
let iconv = null; try { iconv = require('iconv-lite'); } catch (_) { iconv = null; }

const ROOT = path.resolve(__dirname, '..');
const DATA_JSON = path.join(__dirname, 'data.json');
const UPLOAD_DIR = path.join(ROOT, 'server', 'uploads');
const BIG_FILE_MB = 10;
const BIG_FOLDER_MB = 200;
const MB = 1024 * 1024;

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(DATA_JSON)) {
  console.error('\n[X] 缺少数据文件：' + DATA_JSON);
  console.error('    请先在 localhost:8080 页面点顶部「导出 IndexedDB JSON」，');
  console.error('    把下载到的 JSON 文件改名并放到：' + DATA_JSON + '\n');
  process.exit(1);
}

const BIG = '🚫 BIG (仅元信息占位 0B，建议手动重传)';

function tryParseJSON(rawBuf) {
  const GARBLED_SET = new Set([
    0x947C, 0x94C1, 0x94C6, 0x9514, 0x951F, 0x9540, 0x9547, 0x9577, 0x957F, 0x9590, 0x95C2, 0x95C7, 0x95C8, 0x95CE, 0x95F3,
    0x9611, 0x961D, 0x963F, 0x9640, 0x9644, 0x964B, 0x964C, 0x965A, 0x9662, 0x966B, 0x96AF, 0x96BB,
    0x972E, 0x9730, 0x9732, 0x9737, 0x9759, 0x975E, 0x9760, 0x9762, 0x9769, 0x97A6, 0x97A7,
    0x74E7, 0x65C7, 0x56E7
  ]);
  function countGarbled(s) {
    if (!s) return 0;
    let c = 0;
    for (let i = 0; i < s.length; i++) {
      const cp = s.charCodeAt(i);
      if (cp < 0x80) continue;
      if (GARBLED_SET.has(cp)) { c += 3; continue; }
      if (cp >= 0xE000 && cp <= 0xF8FF) { c += 10; continue; }
      if (cp >= 0x20000) { c += 5; continue; }
      if (cp >= 0x8000 && cp <= 0x8CFF) { c += 1; continue; }
      if (cp >= 0x9400 && cp <= 0x97FF) { c += 1; continue; }
    }
    return c;
  }
  const candidates = [];
  if (iconv) {
    candidates.push({ name:'gbk',      decode: () => iconv.decode(rawBuf, 'gbk') });
    candidates.push({ name:'utf8',     decode: () => rawBuf.toString('utf8') });
    candidates.push({ name:'big5',     decode: () => iconv.decode(rawBuf, 'big5') });
    candidates.push({ name:'utf16-le', decode: () => iconv.decode(rawBuf, 'utf-16-le') });
  } else {
    candidates.push({ name:'utf8', decode: () => rawBuf.toString('utf8') });
  }
  const results = [];
  for (const c of candidates) {
    try {
      const str = c.decode();
      try {
        const obj = JSON.parse(str);
        const filesArr = Array.isArray(obj?.files) ? obj.files : [];
        const catsArr  = Array.isArray(obj?.categories) ? obj.categories : [];
        if (!(filesArr.length >= 1 && catsArr.length >= 1)) {
          results.push({ enc:c.name, score:-1, data:null, sample:'[数组为空]' });
          continue;
        }
        const names = [];
        catsArr.forEach(cc => { const n = String(cc.name||''); if (n.length >= 2 && /[\u0080-\uFFFF]/.test(n)) names.push(n); });
        filesArr.forEach(ff => { const n = String(ff.original_name||''); if (n.length >= 2 && /[\u0080-\uFFFF]/.test(n)) names.push(n); });
        let garbledCount = 0;
        names.forEach(n => { if (countGarbled(n) >= 2) garbledCount++; });
        const cleanRate = names.length ? (1 - garbledCount/names.length) : 0.5;
        const sample = catsArr.slice(0,3).map(cc=>cc.name).join(' | ') + ' || ' + (filesArr[0]?.original_name||'').slice(0,40);
        results.push({ enc:c.name, score: cleanRate, data: obj, sample,
                       catCount: catsArr.length, fileCount: filesArr.length });
      } catch (parseErr) {
        results.push({ enc:c.name, score:-0.5, data:null, sample:'[JSON.parse err: '+parseErr.message.slice(0,40)+']' });
      }
    } catch (decodeErr) {
      results.push({ enc:c.name, score:-1, data:null, sample:'[decode err]' });
    }
  }
  results.sort((a,b) => b.score - a.score);
  results.forEach((r, i) => console.log('  [cand #'+(i+1)+'] '+r.enc+'  score='+(r.score*100).toFixed(0).padStart(3)+'%  files='+(r.fileCount||0)+' cats='+(r.catCount||0)+'  样例='+r.sample));
  const best = results[0];
  if (!best || !best.data || best.score < 0.4) throw new Error('所有编码候选质量过低（最佳 '+best?.enc+' score='+(best?.score||0)+'），请人工检查 data.json。');
  console.log('[JSON 编码自动识别 = ' + best.enc + ']  cleanRate=' + (best.score*100).toFixed(0) + '%  分类样例=' + best.sample.split('||')[0].trim());
  return best.data;
}

function b64ToBuffer(b64) {
  if (!b64 || typeof b64 !== 'string') return null;
  try {
    const i = b64.indexOf(',');
    const clean = i >= 0 ? b64.slice(i + 1) : b64;
    return Buffer.from(clean, 'base64');
  } catch (e) { return null; }
}
function safeName(name) { return String(name || 'file').replace(/[\\/:*?"<>|\r\n\t]/g, '_').slice(0, 120); }
function randToken(n = 8) { return crypto.randomBytes(n).toString('hex'); }
function now() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function fmtSize(b) {
  if (b == null) return '-';
  if (b < 1024) return b + ' B';
  if (b < MB) return (b/1024).toFixed(2) + ' KB';
  if (b < 1024*MB) return (b/MB).toFixed(2) + ' MB';
  return (b/1024/MB).toFixed(2) + ' GB';
}

(async function main() {
  const t0 = Date.now();
  console.log('\n================================================');
  console.log('  后台迁移：单机版 IndexedDB JSON -> 全栈系统');
  console.log('================================================\n');

  let data;
  try {
    const rawBuf = fs.readFileSync(DATA_JSON);
    data = tryParseJSON(rawBuf);
  } catch (e) { console.error('[X] data.json 解析失败：' + e.message); process.exit(2); }
  const cats = Array.isArray(data.categories) ? data.categories : [];
  const files = Array.isArray(data.files) ? data.files : [];
  console.log(`[1/5] 解析 JSON：分类 ${cats.length} 个，资料 ${files.length} 条`);

  /* 2. 加载 db.js Proxy，等 ready() 之后直接用 Proxy 句柄（它内部 .prepare 已经 bind 到真实 db 句柄，不需要再接收返回值赋给另一个变量） */
  const db = require(path.join(ROOT, 'server', 'database', 'db.js'));
  await db.ready();
  console.log('[2/5] data.db 已就绪 (sql.js)');

  /* 3. 同步分类：oldId -> newId */
  const oldToNewCat = {};
  for (const oc of cats) {
    const oname = String(oc.name || '未命名分类').trim();
    if (!oname) continue;
    let row = db.prepare('SELECT * FROM file_categories WHERE name = ? LIMIT 1').get(oname);
    if (!row) {
      const info = db.prepare(`INSERT INTO file_categories (name, description, parent_id, sort_order, created_at) VALUES (?,?,?,?,?)`).run(
        oname, oc.description || '', 0, oc.sort_order || 0, now()
      );
      const newId = info.lastInsertRowid;
      console.log(`   [分类新建] ${oname}  -> id=${newId}`);
      oldToNewCat[oc.id] = newId;
    } else {
      oldToNewCat[oc.id] = row.id;
    }
  }
  console.log(`[3/5] 分类同步完成（映射 ${Object.keys(oldToNewCat).length} 个）`);

  /* 4. 查重 + 逐条迁移 */
  const ok = [], skipExist = [], skipBig = [], fail = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const original_name = String(f.original_name || ('未命名_' + (f.id || i)));
    const file_size = Number(f.file_size) || 0;
    const oldCatId = f.category_id;
    const newCatId = (oldCatId != null && oldToNewCat[oldCatId]) ? oldToNewCat[oldCatId] : null;
    const catLabel = (newCatId ? ((cats.find(c => c.id === oldCatId) || {}).name || '') : '未分类') || '未分类';

    /* 查重：original_name + file_size + 分类名 三合一 */
    const exist = newCatId
      ? db.prepare('SELECT id FROM files WHERE original_name = ? AND file_size = ? AND category_id = ? LIMIT 1').get(original_name, file_size, newCatId)
      : db.prepare('SELECT id FROM files WHERE original_name = ? AND file_size = ? AND (category_id IS NULL OR category_id = 0) LIMIT 1').get(original_name, file_size);

    if (exist) { skipExist.push(original_name + ' (' + fmtSize(file_size) + ' / ' + catLabel + ')'); continue; }

    /* 分类 */
    try {
      if (f.is_text) {
        const content = String(f.content || '');
        const fname = 'text_' + Date.now() + '_' + randToken(6) + '.txt';
        const abs = path.join(UPLOAD_DIR, fname);
        fs.writeFileSync(abs, Buffer.from(content, 'utf-8'));
        const info = db.prepare(`INSERT INTO files (original_name, file_name, file_path, file_type, file_size, is_folder, is_text, folder_structure, category_id, description, tags, download_count, uploader_id, uploader_name, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          original_name, fname, '/api/files/download/' + fname,
          'text/plain', Buffer.byteLength(content, 'utf-8'),
          0, 1, null,
          newCatId, f.description || '', f.tags || '',
          0, 1, 'admin', now(), now()
        );
        ok.push({ n: original_name, s: fmtSize(Buffer.byteLength(content, 'utf-8')), t: 'text', id: info.lastInsertRowid });
      } else if (f.is_folder) {
        const list = Array.isArray(f.folder_structure) ? f.folder_structure : [];
        const totalMB = file_size / MB;
        const isBig = totalMB > BIG_FOLDER_MB;
        const folderName = safeName(original_name);
        const dirName = `folder_${Date.now()}_${randToken(6)}`;
        const dirAbs = path.join(UPLOAD_DIR, dirName);
        fs.mkdirSync(dirAbs, { recursive: true });

        const structure = [];
        for (const item of list) {
          const rel = String(item.relative_path || item.name || ('f_' + i)).replace(/\\/g, '/');
          const parts = rel.split('/').filter(Boolean);
          const nameOnly = parts.pop() || 'file';
          const sub = parts.length ? path.join(dirAbs, ...parts) : dirAbs;
          fs.mkdirSync(sub, { recursive: true });
          const absFile = path.join(sub, safeName(nameOnly));
          let buf = null;
          if (!isBig && item.base64) buf = b64ToBuffer(item.base64);
          if (!buf) buf = Buffer.alloc(0);
          fs.writeFileSync(absFile, buf);
          const relFromUploads = path.join(dirName, rel).split(path.sep).join('/');
          structure.push({
            name: nameOnly,
            relative_path: rel,
            size: Number(item.size) || buf.length,
            type: item.type || 'application/octet-stream',
            path: '/api/files/download/' + relFromUploads
          });
        }
        const folderFileCount = (f.folder_file_count != null) ? Number(f.folder_file_count) : list.length;

        let desc = String(f.description || '');
        if (isBig) desc += (desc ? '\n\n' : '') + `【迁移说明】${BIG}（文件夹包 ${totalMB.toFixed(0)}MB > ${BIG_FOLDER_MB}MB 上限），建议直接在全栈系统中重新上传原文件夹以获得完整内容。`;

        const info = db.prepare(`INSERT INTO files (original_name, file_name, file_path, file_type, file_size, is_folder, is_text, folder_structure, folder_file_count, category_id, description, tags, download_count, uploader_id, uploader_name, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          original_name, folderName, '/api/files/download/' + dirName,
          'application/x-folder', file_size,
          1, 0, JSON.stringify(structure), folderFileCount,
          newCatId, desc, f.tags || '',
          0, 1, 'admin', now(), now()
        );
        if (isBig) skipBig.push(original_name + ' (' + fmtSize(file_size) + ')');
        else ok.push({ n: original_name, s: fmtSize(file_size), t: 'folder(' + folderFileCount + ')', id: info.lastInsertRowid });
      } else {
        const totalMB = file_size / MB;
        const isBig = totalMB > BIG_FILE_MB;
        let buf = null;
        if (!isBig && f.file_path) buf = b64ToBuffer(f.file_path);
        const ext = (original_name.match(/\.([A-Za-z0-9]{1,10})$/) || [])[1] || '';
        const fname = (ext ? '' : 'file_') + Date.now() + '_' + randToken(8) + (ext ? '.' + ext : '');
        const abs = path.join(UPLOAD_DIR, fname);
        const realBuf = buf || Buffer.alloc(0);
        fs.writeFileSync(abs, realBuf);
        let desc = String(f.description || '');
        if (isBig) desc += (desc ? '\n\n' : '') + `【迁移说明】${BIG}（单文件 ${totalMB.toFixed(1)}MB > ${BIG_FILE_MB}MB 上限），建议直接在全栈系统中重新上传原文件以获得完整内容。`;
        const actualSize = realBuf.length ? realBuf.length : file_size;
        const info = db.prepare(`INSERT INTO files (original_name, file_name, file_path, file_type, file_size, is_folder, is_text, folder_structure, category_id, description, tags, download_count, uploader_id, uploader_name, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
          original_name, fname, '/api/files/download/' + fname,
          f.file_type || 'application/octet-stream', actualSize,
          0, 0, null,
          newCatId, desc, f.tags || '',
          0, 1, 'admin', now(), now()
        );
        if (isBig) skipBig.push(original_name + ' (' + fmtSize(file_size) + ')');
        else ok.push({ n: original_name, s: fmtSize(actualSize), t: 'file', id: info.lastInsertRowid });
      }
    } catch (e) {
      fail.push({ n: original_name + ' (' + catLabel + ')', err: String(e.message || e) });
    }
  }

  /* 5. 手动 save */
  try { if (typeof db._save === 'function') { db._save(); console.log('[4/5] data.db 已落盘'); } }
  catch (e) { console.error('[W] saveDatabase failed: ' + e.message); }

  console.log('\n================================================');
  console.log('  迁移结果');
  console.log('================================================');
  console.log(`✅ 成功写入：${ok.length} 条`);
  ok.slice(0, 20).forEach(r => console.log('   - [' + r.t + '] ' + r.n + '  ' + r.s + (r.id ? '  #' + r.id : '')));
  if (ok.length > 20) console.log('   ... 其余 ' + (ok.length - 20) + ' 条省略');

  console.log(`\n⏭  跳过已存在：${skipExist.length} 条（新系统已经有相同名称/大小/分类的记录）`);
  skipExist.slice(0, 15).forEach(s => console.log('   - ' + s));

  console.log(`\n🟡 跳过大文件（0B 占位，建议手动重传）：${skipBig.length} 条`);
  skipBig.forEach(s => console.log('   - ' + s));

  console.log(`\n❌ 失败：${fail.length} 条`);
  fail.slice(0, 30).forEach(x => console.log('   - ' + x.n + '  :: ' + x.err));

  console.log('\n⏱  总用时：' + Math.round((Date.now() - t0)/1000) + ' 秒');
  console.log('\n👉 接下来请打开 http://localhost:5173/ (或当前可用的 5174/5175) → 登录 admin/admin123 → 文件资料管理查看');
  if (skipBig.length) console.log('👉 被跳过的 ' + skipBig.length + ' 个大文件，请直接在全栈系统中用「上传文件 / 上传文件夹」按钮重新拖入原文件/原文件夹以获得完整内容。\n');

  process.exit(fail.length ? 3 : 0);
})().catch(e => { console.error('[FATAL] ' + e.message); console.error(e.stack); process.exit(9); });
