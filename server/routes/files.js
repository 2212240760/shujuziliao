const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../database/db');
const { authMiddleware, addLog } = require('../middleware/auth');

const router = express.Router();

const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => { cb(null, uploadDir); },
  filename: (req, file, cb) => {
    const ts = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    const ext = path.extname(file.originalname);
    cb(null, `${ts}${ext}`);
  }
});
const upload = multer({ storage });

/* ------- [白名单免鉴权] 纯内容预览 / 文件流 / 下载（因 <img>/<iframe>/window.open 无法加 Authorization Header） ------- */
router.get('/:id/content', (req, res) => {
  const { id } = req.params;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).json({ message: '记录不存在' });
  if (file.is_folder) {
    let list = [];
    try { list = file.folder_structure ? JSON.parse(file.folder_structure) : []; } catch (e) { list = []; }
    return res.json({
      id: file.id, title: file.original_name, is_folder: 1, total: list.length,
      total_size: file.file_size, category_id: file.category_id,
      description: file.description, tags: file.tags, created_at: file.created_at
    });
  }
  if (file.is_text && file.content) {
    return res.json({
      id: file.id, title: file.original_name, content: file.content,
      category_id: file.category_id, description: file.description, tags: file.tags, created_at: file.created_at
    });
  }
  const absPath = path.join(__dirname, '..', 'uploads', file.file_name);
  if (!fs.existsSync(absPath)) return res.status(404).json({ message: '文件已丢失' });
  const ext = path.extname(file.original_name).toLowerCase();
  const textExts = ['.txt', '.md', '.csv', '.json', '.xml', '.html', '.htm', '.log', '.ini', '.conf'];
  if (textExts.includes(ext) || (file.file_type && file.file_type.startsWith('text/'))) {
    const content = fs.readFileSync(absPath, 'utf8');
    return res.json({ id: file.id, title: file.original_name, content, created_at: file.created_at });
  }
  res.status(400).json({ message: '该文件类型不支持纯内容预览，请使用预览接口' });
});

router.get('/:id/raw', (req, res) => {
  const { id } = req.params;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).send('Not Found');
  if (file.is_text && file.content) {
    res.type('text/plain; charset=utf-8');
    return res.send(file.content);
  }
  const absPath = path.join(__dirname, '..', 'uploads', file.file_name);
  if (!fs.existsSync(absPath)) return res.status(404).send('File missing');
  res.sendFile(absPath);
});

router.get('/:id/download-item', (req, res) => {
  const { id } = req.params;
  const { idx } = req.query;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file || !file.is_folder) return res.status(400).json({ message: '参数错误' });
  let list = [];
  try { list = file.folder_structure ? JSON.parse(file.folder_structure) : []; } catch (e) { list = []; }
  const index = parseInt(idx);
  const item = list[index - 1];
  if (!item) return res.status(404).json({ message: '未找到该文件' });
  const absPath = path.join(uploadDir, item.sub_path || '');
  if (!fs.existsSync(absPath)) return res.status(404).json({ message: '文件已丢失' });
  db.prepare('UPDATE files SET download_count = download_count + 1 WHERE id = ?').run(id);
  res.download(absPath, item.name);
});

router.get('/:id/download', (req, res) => {
  const { id } = req.params;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).json({ message: '文件不存在' });
  if (file.is_folder) {
    let list = [];
    try { list = file.folder_structure ? JSON.parse(file.folder_structure) : []; } catch (e) { list = []; }
    return res.json({
      is_folder: 1, name: file.original_name, total: list.length,
      items: list.map(it => ({
        idx: it.idx, name: it.name, size: it.size,
        url: `/api/files/${id}/download-item?idx=${it.idx}`,
        relpath: it.relative_path
      }))
    });
  }
  if (file.is_text && file.content) {
    db.prepare('UPDATE files SET download_count = download_count + 1 WHERE id = ?').run(id);
    res.set({ 'Content-Disposition': `attachment; filename="${encodeURIComponent(file.original_name)}.txt"`, 'Content-Type': 'text/plain;charset=utf-8' });
    return res.send(file.content);
  }
  const absPath = path.join(__dirname, '..', 'uploads', file.file_name);
  if (!fs.existsSync(absPath)) return res.status(404).json({ message: '文件已丢失' });
  db.prepare('UPDATE files SET download_count = download_count + 1 WHERE id = ?').run(id);
  res.download(absPath, file.original_name);
});

router.use(authMiddleware);

/* ------- 分类 ------- */
router.get('/categories', (req, res) => {
  const categories = db.prepare(`
    SELECT fc.*, (SELECT COUNT(*) FROM files f WHERE f.category_id = fc.id) as file_count
    FROM file_categories fc ORDER BY fc.sort_order ASC, fc.id ASC
  `).all();
  const templates = db.prepare(`SELECT id, name FROM ledger_templates ORDER BY id ASC`).all();
  res.json({ categories, templates });
});
router.post('/categories', (req, res) => {
  const { name, description, parent_id = 0, sort_order = 0 } = req.body;
  if (!name) return res.status(400).json({ message: '请输入分类名称' });
  const r = db.prepare(`INSERT INTO file_categories (name, description, parent_id, sort_order) VALUES (?, ?, ?, ?)`).run(name, description || '', parent_id, sort_order);
  addLog(req.user.id, '创建分类', '文件管理', `创建分类: ${name}`, req.ip);
  res.json({ message: '分类创建成功', id: r.lastInsertRowid });
});
router.put('/categories/:id', (req, res) => {
  const { id } = req.params;
  const { name, description, sort_order } = req.body;
  db.prepare(`UPDATE file_categories SET name = ?, description = ?, sort_order = ? WHERE id = ?`).run(name, description || '', sort_order || 0, id);
  addLog(req.user.id, '更新分类', '文件管理', `更新分类ID: ${id}`, req.ip);
  res.json({ message: '分类更新成功' });
});
router.delete('/categories/:id', (req, res) => {
  const { id } = req.params;
  const c = db.prepare('SELECT COUNT(*) as count FROM files WHERE category_id = ?').get(id).count;
  if (c > 0) return res.status(400).json({ message: '该分类下还有文件，无法删除' });
  db.prepare('DELETE FROM file_categories WHERE id = ?').run(id);
  addLog(req.user.id, '删除分类', '文件管理', `删除分类ID: ${id}`, req.ip);
  res.json({ message: '分类删除成功' });
});

router.post('/categories/reorder', (req, res) => {
  const { ids = [] } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: '请提供分类ID列表' });
  const validIds = ids.map(i => Number(i)).filter(n => !isNaN(n) && n > 0);
  const placeholders = validIds.map(() => '?').join(',');
  const existInfo = db.prepare(`SELECT COUNT(*) as c FROM file_categories WHERE id IN (${placeholders})`).get(...validIds);
  if ((existInfo?.c || 0) !== validIds.length) return res.status(400).json({ message: '存在无效的分类ID' });
  const updateStmt = db.prepare('UPDATE file_categories SET sort_order = ? WHERE id = ?');
  for (let i = 0; i < validIds.length; i++) {
    updateStmt.run(i, validIds[i]);
  }
  addLog(req.user.id, '分类排序', '文件管理', `共调整 ${validIds.length} 个分类的顺序`, req.ip);
  res.json({ message: '分类排序已更新', updated: validIds.length });
});

router.get('/categories/tree', (req, res) => {
  const rows = db.prepare(`
    SELECT fc.*, (SELECT COUNT(*) FROM files f WHERE f.category_id = fc.id) as file_count
    FROM file_categories fc ORDER BY fc.sort_order ASC, fc.id ASC
  `).all();
  const map = new Map();
  const roots = [];
  rows.forEach(r => {
    const node = { ...r, children: [] };
    map.set(r.id, node);
  });
  rows.forEach(r => {
    const node = map.get(r.id);
    const pid = r.parent_id || 0;
    if (pid > 0 && map.has(pid)) {
      map.get(pid).children.push(node);
    } else {
      roots.push(node);
    }
  });
  res.json(roots);
});

/* ------- 列表 ------- */
router.get('/stats', (req, res) => {
  try {
    const total_info = db.prepare(`
      SELECT
        COUNT(*) as total_files,
        SUM(CASE WHEN is_folder = 1 THEN 1 ELSE 0 END) as total_folders,
        SUM(CASE WHEN is_folder = 0 THEN 1 ELSE 0 END) as total_documents,
        COALESCE(SUM(file_size), 0) as total_size,
        COALESCE(SUM(download_count), 0) as total_downloads
      FROM files
    `).get();
    const by_category = db.prepare(`
      SELECT
        fc.id, fc.name,
        COUNT(f.id) as file_count,
        COALESCE(SUM(f.file_size), 0) as total_size
      FROM file_categories fc
      LEFT JOIN files f ON f.category_id = fc.id
      GROUP BY fc.id ORDER BY fc.sort_order ASC, fc.id ASC
    `).all();
    const by_type_rows = db.prepare(`
      SELECT file_type, COUNT(*) as cnt, COALESCE(SUM(file_size), 0) as sz
      FROM files WHERE file_type IS NOT NULL AND file_type != '' AND is_folder = 0
      GROUP BY file_type ORDER BY cnt DESC LIMIT 20
    `).all();
    const by_type = {};
    by_type_rows.forEach(r => { by_type[r.file_type] = { count: r.cnt, size: r.sz }; });
    const last7 = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const r = db.prepare(`
        SELECT COUNT(*) as cnt, COALESCE(SUM(file_size), 0) as sz
        FROM files WHERE substr(created_at, 1, 10) = ?
      `).get(ds);
      last7.push({ date: ds, count: r.cnt || 0, size: r.sz || 0 });
    }
    const top_downloads = db.prepare(`
      SELECT id, original_name, download_count, file_size, category_id, file_type, created_at
      FROM files WHERE download_count > 0 ORDER BY download_count DESC LIMIT 10
    `).all();
    res.json({
      total_files: total_info.total_files || 0,
      total_folders: total_info.total_folders || 0,
      total_documents: total_info.total_documents || 0,
      total_size: total_info.total_size || 0,
      total_downloads: total_info.total_downloads || 0,
      by_category,
      by_type,
      last_7_days_upload: last7,
      top_downloads
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: '统计失败：' + e.message });
  }
});

router.get('/', (req, res) => {
  const {
    page = 1, page_size = 10, keyword = '', category_id = '',
    file_type = '', is_folder = '', uploader_id = '',
    date_from = '', date_to = '',
    sort_by = 'id', sort_order = 'DESC'
  } = req.query;
  const offset = (page - 1) * page_size;
  let where = 'WHERE 1=1'; const p = [];
  if (keyword) {
    where += ' AND (f.original_name LIKE ? OR f.description LIKE ? OR f.tags LIKE ? OR f.content LIKE ? OR f.folder_structure LIKE ?)';
    p.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  if (category_id !== '') { where += ' AND f.category_id = ?'; p.push(category_id); }
  if (file_type) { where += ' AND f.file_type LIKE ?'; p.push(`%${file_type}%`); }
  if (is_folder !== '') { where += ' AND f.is_folder = ?'; p.push(is_folder === '1' || is_folder === 1 || is_folder === true ? 1 : 0); }
  if (uploader_id) { where += ' AND f.uploader_id = ?'; p.push(uploader_id); }
  if (date_from) { where += ' AND substr(f.created_at, 1, 10) >= ?'; p.push(String(date_from).slice(0, 10)); }
  if (date_to) { where += ' AND substr(f.created_at, 1, 10) <= ?'; p.push(String(date_to).slice(0, 10)); }

  const allowSorts = ['id', 'original_name', 'file_size', 'download_count', 'created_at', 'updated_at', 'category_id', 'is_folder', 'uploader_id'];
  const safeSort = allowSorts.includes(String(sort_by)) ? 'f.' + String(sort_by) : 'f.id';
  const safeOrder = String(sort_order).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const list = db.prepare(`
    SELECT f.*, fc.name as category_name, u.real_name as uploader_name
    FROM files f
    LEFT JOIN file_categories fc ON f.category_id = fc.id
    LEFT JOIN users u ON f.uploader_id = u.id
    ${where}
    ORDER BY ${safeSort} ${safeOrder}
    LIMIT ? OFFSET ?
  `).all(...p, parseInt(page_size), offset);
  const total = db.prepare(`SELECT COUNT(*) as count FROM files f ${where}`).get(...p).count;
  res.json({ list, total: parseInt(total) });
});

/* ------- 上传文件 ------- */
router.post('/upload', upload.array('files', 2000), (req, res) => {
  const { category_id, description, tags } = req.body;
  const uploaded = [];
  for (const file of req.files) {
    const r = db.prepare(`
      INSERT INTO files (original_name, file_name, file_path, file_size, file_type, category_id, description, tags, uploader_id, is_text, is_folder, storage_mode)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'disk')
    `).run(file.originalname, file.filename, `/uploads/${file.filename}`, file.size, file.mimetype,
           category_id || null, description || '', tags || '', req.user.id);
    uploaded.push({ id: r.lastInsertRowid, original_name: file.originalname, file_size: file.size });
  }
  addLog(req.user.id, '上传文件', '文件管理', `上传 ${uploaded.length} 个文件`, req.ip);
  res.json({ message: '文件上传成功', files: uploaded });
});

/* ------- 上传文件夹（单条记录包） ------- */
router.post('/upload-folder', upload.any(), (req, res) => {
  try {
    const { category_id, folder_name, description } = req.body;
    const metadataRaw = req.body.metadata || req.body.relpaths;
    let relpaths = [];
    try { relpaths = typeof metadataRaw === 'string' ? JSON.parse(metadataRaw) : (Array.isArray(metadataRaw) ? metadataRaw : []); } catch (e) { relpaths = []; }
    const files = req.files || [];
    if (!folder_name) return res.status(400).json({ message: '缺少文件夹名称' });

    const ts = Date.now();
    const folderRelDir = `folder_${ts}_${Math.random().toString(36).slice(2, 6)}`;
    const folderAbsDir = path.join(uploadDir, folderRelDir);
    fs.mkdirSync(folderAbsDir, { recursive: true });

    const structure = [];
    let totalSize = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const rel = (relpaths[i] && typeof relpaths[i] === 'string') ? relpaths[i] : (f.originalname);
      const normalized = rel.replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);
      if (parts.length === 0) parts.push(f.originalname);
      const onlyName = parts[parts.length - 1];
      const subDirs = parts.slice(0, -1);
      let absDir = folderAbsDir;
      if (subDirs.length) { absDir = path.join(folderAbsDir, subDirs.join(path.sep)); fs.mkdirSync(absDir, { recursive: true }); }
      const absFinal = path.join(absDir, onlyName);
      try { fs.renameSync(f.path, absFinal); } catch (e) { fs.copyFileSync(f.path, absFinal); fs.unlinkSync(f.path); }
      const size = fs.statSync(absFinal).size;
      totalSize += size;
      structure.push({
        idx: i + 1,
        name: onlyName,
        size,
        type: f.mimetype || '',
        relative_path: normalized,
        sub_path: path.join(folderRelDir, subDirs.join(path.sep), onlyName).replace(/\\/g, '/'),
        storage_mode: 'disk'
      });
    }
    const folderJson = JSON.stringify(structure);
    const desc = (description || '') + (description ? '\n' : '') + `文件夹包，共 ${structure.length} 个文件`;
    const r = db.prepare(`
      INSERT INTO files (original_name, file_name, file_path, file_size, file_type, category_id, description, tags, uploader_id, is_text, is_folder, folder_structure, storage_mode)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, 'disk_folder')
    `).run(folder_name, folderRelDir, `/uploads/${folderRelDir}`, totalSize, 'application/x-folder',
           category_id || null, desc, '', req.user.id, folderJson);
    addLog(req.user.id, '上传文件夹', '文件管理', `导入文件夹「${folder_name}」，共 ${structure.length} 个文件，总大小 ${totalSize}`, req.ip);
    res.json({ id: r.lastInsertRowid, total: structure.length, total_size: totalSize });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: '文件夹导入失败：' + e.message });
  }
});

/* ------- 纯文字记录 ------- */
router.post('/text', (req, res) => {
  const { title, content, category_id, description, tags } = req.body;
  if (!title || !content) return res.status(400).json({ message: '请填写标题和内容' });
  const ts = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const fileName = `text_${ts}.txt`;
  const filePath = path.join(uploadDir, fileName);
  fs.writeFileSync(filePath, content, 'utf8');
  const r = db.prepare(`
    INSERT INTO files (original_name, file_name, file_path, file_size, file_type, category_id, description, tags, content, is_text, is_folder, uploader_id, storage_mode)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, 'disk_text')
  `).run(title, fileName, `/uploads/${fileName}`, Buffer.byteLength(content, 'utf8'), 'text/plain',
         category_id || null, description || '', tags || '', content, req.user.id);
  addLog(req.user.id, '创建文字记录', '文件管理', `创建文字记录: ${title}`, req.ip);
  res.json({ message: '文字记录创建成功', id: r.lastInsertRowid });
});

router.get('/:id/folder-structure', (req, res) => {
  const { id } = req.params;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).json({ message: '记录不存在' });
  if (!file.is_folder) return res.status(400).json({ message: '该记录不是文件夹包' });
  let list = [];
  try { list = file.folder_structure ? JSON.parse(file.folder_structure) : []; } catch (e) { list = []; }
  res.json({ id: file.id, name: file.original_name, total: list.length, total_size: file.file_size, items: list });
});

router.put('/text/:id', (req, res) => {
  const { id } = req.params;
  const { title, content, category_id, description, tags } = req.body;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).json({ message: '记录不存在' });
  const finalTitle = title || file.original_name;
  const finalContent = content !== undefined ? content : file.content;
  const finalSize = finalContent ? Buffer.byteLength(finalContent, 'utf8') : file.file_size;
  if (content !== undefined) {
    const fp = path.join(uploadDir, file.file_name);
    if (fs.existsSync(fp)) fs.writeFileSync(fp, content, 'utf8');
  }
  db.prepare(`
    UPDATE files SET original_name = ?, content = ?, file_size = ?, category_id = ?, description = ?, tags = ? WHERE id = ?
  `).run(finalTitle, finalContent, finalSize,
        category_id !== undefined ? category_id : file.category_id,
        description !== undefined ? description : file.description,
        tags !== undefined ? tags : file.tags, id);
  addLog(req.user.id, '更新文字记录', '文件管理', `更新文字记录ID: ${id}`, req.ip);
  res.json({ message: '文字记录更新成功' });
});

/* ------- 更新元信息 ------- */
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const { category_id, description, tags, original_name } = req.body;
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!f) return res.status(404).json({ message: '记录不存在' });
  db.prepare(`
    UPDATE files SET category_id = ?, description = ?, tags = ?, original_name = ? WHERE id = ?
  `).run(category_id !== undefined ? category_id : f.category_id,
         description !== undefined ? description : f.description,
         tags !== undefined ? tags : f.tags,
         original_name !== undefined ? original_name : f.original_name,
         id);
  addLog(req.user.id, '更新文件', '文件管理', `更新文件ID: ${id}`, req.ip);
  res.json({ message: '文件信息更新成功' });
});

/* ------- 单个删除 ------- */
const deleteFilesInFolderRecord = (row) => {
  try {
    let list = [];
    try { list = row.folder_structure ? JSON.parse(row.folder_structure) : []; } catch (e) { list = []; }
    const dirs = new Set();
    for (const it of list) {
      const abs = path.join(uploadDir, it.sub_path || '');
      if (fs.existsSync(abs)) try { fs.unlinkSync(abs); } catch (e) {}
      let dir = path.dirname(abs);
      while (dir && dir.length > uploadDir.length) { dirs.add(dir); dir = path.dirname(dir); }
    }
    const arr = Array.from(dirs).sort((a, b) => b.length - a.length);
    for (const d of arr) {
      try { if (fs.existsSync(d) && fs.readdirSync(d).length === 0) fs.rmdirSync(d); } catch (e) {}
    }
    const folderDir = path.join(uploadDir, row.file_name);
    if (fs.existsSync(folderDir)) try { fs.rmSync(folderDir, { recursive: true, force: true }); } catch (e) {}
  } catch (e) { console.error(e); }
};
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const file = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
  if (!file) return res.status(404).json({ message: '文件不存在' });
  if (file.is_folder) {
    deleteFilesInFolderRecord(file);
  } else {
    const abs = path.join(__dirname, '..', 'uploads', file.file_name);
    if (fs.existsSync(abs)) try { fs.unlinkSync(abs); } catch (e) {}
  }
  db.prepare('DELETE FROM files WHERE id = ?').run(id);
  addLog(req.user.id, '删除文件', '文件管理', `删除文件: ${file.original_name}`, req.ip);
  res.json({ message: '文件删除成功' });
});

/* ------- 批量删除 ------- */
router.post('/batch-delete', (req, res) => {
  const { ids = [] } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: '请选择要删除的记录' });
  let ok = 0, fail = 0; const names = [];
  for (const id of ids) {
    try {
      const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id);
      if (!f) { fail++; continue; }
      if (f.is_folder) deleteFilesInFolderRecord(f);
      else {
        const abs = path.join(__dirname, '..', 'uploads', f.file_name);
        if (fs.existsSync(abs)) try { fs.unlinkSync(abs); } catch (e) {}
      }
      db.prepare('DELETE FROM files WHERE id = ?').run(id);
      names.push(f.original_name); ok++;
    } catch (e) { fail++; }
  }
  addLog(req.user.id, '批量删除文件', '文件管理', `成功 ${ok} 条，失败 ${fail} 条：${names.slice(0, 10).join('、')}`, req.ip);
  res.json({ ok, fail, message: `成功删除 ${ok} 条${fail ? `，失败 ${fail} 条` : ''}` });
});

router.post('/batch-move', (req, res) => {
  const { ids = [], category_id = null } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: '请选择要移动的文件' });
  const validIds = ids.map(i => Number(i)).filter(n => !isNaN(n) && n > 0);
  if (validIds.length === 0) return res.status(400).json({ message: '没有有效的文件ID' });
  const catNum = category_id === null || category_id === '' ? null : Number(category_id);
  if (catNum !== null) {
    const cat = db.prepare('SELECT id FROM file_categories WHERE id = ?').get(catNum);
    if (!cat) return res.status(404).json({ message: '目标分类不存在' });
  }
  const placeholders = validIds.map(() => '?').join(',');
  const info = db.prepare(`SELECT COUNT(*) as c FROM files WHERE id IN (${placeholders})`).get(...validIds);
  const total = info?.c || 0;
  if (total === 0) return res.status(400).json({ message: '没有找到可移动的文件' });
  db.prepare(`UPDATE files SET category_id = ? WHERE id IN (${placeholders})`).run(catNum, ...validIds);
  addLog(req.user.id, '批量移动文件', '文件管理', `共 ${validIds.length} 个文件移动到分类ID=${catNum}，实际更新 ${total} 条`, req.ip);
  res.json({ message: `已移动 ${total} 个文件`, updated: total, ids: validIds, category_id: catNum });
});

module.exports = router;
