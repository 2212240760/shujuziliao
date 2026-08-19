const express = require('express');
const XLSX = require('xlsx');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../database/db');
const { authMiddleware, addLog } = require('../middleware/auth');

const router = express.Router();

const tmpDir = path.join(__dirname, '..', 'tmp');
if (!fs.existsSync(tmpDir)) {
  try { fs.mkdirSync(tmpDir, { recursive: true }); } catch (e) {}
}

const importStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tmpDir),
  filename: (req, file, cb) => {
    const stamp = Date.now() + '_' + Math.round(Math.random() * 1e6);
    cb(null, 'ledger_import_' + stamp + path.extname(file.originalname || '.xlsx'));
  }
});
const importUpload = multer({
  storage: importStorage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }
});

router.use(authMiddleware);

router.get('/templates', (req, res) => {
  const templates = db.prepare(`
    SELECT lt.*, 
      (SELECT COUNT(*) FROM ledger_records lr WHERE lr.template_id = lt.id) as record_count
    FROM ledger_templates lt
    ORDER BY lt.id DESC
  `).all();
  
  templates.forEach(t => {
    t.fields = JSON.parse(t.fields);
  });
  
  res.json(templates);
});

router.post('/templates', (req, res) => {
  const { name, description, fields } = req.body;
  
  if (!name || !fields || !Array.isArray(fields)) {
    return res.status(400).json({ message: '请填写完整信息' });
  }

  const result = db.prepare(`
    INSERT INTO ledger_templates (name, description, fields)
    VALUES (?, ?, ?)
  `).run(name, description || '', JSON.stringify(fields));

  addLog(req.user.id, '创建台账模板', '台账管理', `创建模板: ${name}`, req.ip);
  res.json({ message: '模板创建成功', id: result.lastInsertRowid });
});

router.put('/templates/:id', (req, res) => {
  const { id } = req.params;
  const { name, description, fields } = req.body;

  db.prepare(`
    UPDATE ledger_templates SET name = ?, description = ?, fields = ?
    WHERE id = ?
  `).run(name, description || '', JSON.stringify(fields), id);

  addLog(req.user.id, '更新台账模板', '台账管理', `更新模板ID: ${id}`, req.ip);
  res.json({ message: '模板更新成功' });
});

router.delete('/templates/:id', (req, res) => {
  const { id } = req.params;
  
  const recordCount = db.prepare('SELECT COUNT(*) as count FROM ledger_records WHERE template_id = ?').get(id).count;
  if (recordCount > 0) {
    return res.status(400).json({ message: '该模板下还有记录，请先删除记录' });
  }

  db.prepare('DELETE FROM ledger_templates WHERE id = ?').run(id);
  addLog(req.user.id, '删除台账模板', '台账管理', `删除模板ID: ${id}`, req.ip);
  res.json({ message: '模板删除成功' });
});

router.get('/templates/:id/fields', (req, res) => {
  const { id } = req.params;
  const tpl = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(id);
  if (!tpl) return res.status(404).json({ message: '模板不存在' });
  const total = db.prepare('SELECT COUNT(*) as c FROM ledger_records WHERE template_id = ?').get(id).c || 0;
  let fields = [];
  try { fields = JSON.parse(tpl.fields || '[]'); } catch (e) { fields = []; }
  res.json({
    id: tpl.id,
    name: tpl.name,
    description: tpl.description || '',
    fields,
    total_records: parseInt(total),
    created_at: tpl.created_at
  });
});

router.get('/stats', (req, res) => {
  try {
    const total_info = db.prepare(`SELECT COUNT(*) as total FROM ledger_records`).get();
    const templates = db.prepare(`
      SELECT lt.id, lt.name,
        (SELECT COUNT(*) FROM ledger_records lr WHERE lr.template_id = lt.id) as record_count
      FROM ledger_templates lt ORDER BY lt.id ASC
    `).all();
    const by_creator_rows = db.prepare(`
      SELECT lr.creator_id,
        COALESCE(u.real_name, u.username, '未知') as creator_name,
        COUNT(*) as cnt
      FROM ledger_records lr
      LEFT JOIN users u ON u.id = lr.creator_id
      GROUP BY lr.creator_id ORDER BY cnt DESC LIMIT 20
    `).all();
    const by_creator = by_creator_rows.map(r => ({
      creator_id: r.creator_id,
      creator_name: r.creator_name,
      count: r.cnt
    }));
    const last7 = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const r = db.prepare(`SELECT COUNT(*) as c FROM ledger_records WHERE substr(created_at, 1, 10) = ?`).get(ds);
      last7.push({ date: ds, count: r.c || 0 });
    }
    res.json({
      total_records: total_info.total || 0,
      template_count: templates.length,
      templates,
      by_creator,
      last_7_days_create: last7
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: '统计失败：' + e.message });
  }
});

router.get('/records', (req, res) => {
  const {
    page = 1, page_size = 10, template_id, keyword = '',
    creator_id = '', date_from = '', date_to = '',
    sort_by = 'id', sort_order = 'DESC'
  } = req.query;
  const offset = (page - 1) * page_size;

  let whereSql = 'WHERE 1=1';
  const params = [];

  if (template_id) {
    whereSql += ' AND lr.template_id = ?';
    params.push(template_id);
  }
  if (keyword) {
    whereSql += ' AND lr.data LIKE ?';
    params.push('%' + keyword + '%');
  }
  const filtersObj = req.query.filters ? (typeof req.query.filters === 'string' ? JSON.parse(req.query.filters) : req.query.filters) : {};
  if (filtersObj && typeof filtersObj === 'object') {
    Object.keys(filtersObj).forEach(k => {
      const val = filtersObj[k];
      if (val == null || val === '' || (Array.isArray(val) && val.length === 0)) return;
      if (k === '_id_range') return;
      const jp = 'json_extract(lr.data, ' + JSON.stringify('$.' + k) + ')';
      if (Array.isArray(val)) {
        const placeholders = val.map(() => '?').join(',');
        whereSql += ' AND (' + jp + ') IN (' + placeholders + ')';
        val.forEach(v => params.push(String(v)));
        return;
      }
      if (typeof val === 'object' && (val.from !== undefined || val.to !== undefined)) {
        if (val.from) { whereSql += ' AND (' + jp + ') >= ?'; params.push(String(val.from)); }
        if (val.to) { whereSql += ' AND (' + jp + ') <= ?'; params.push(String(val.to)); }
        return;
      }
      whereSql += ' AND (' + jp + ') LIKE ?';
      params.push('%' + String(val) + '%');
    });
  }
  if (req.query.date_field && (req.query.date_from || req.query.date_to)) {
    const jp = 'json_extract(lr.data, ' + JSON.stringify('$.' + req.query.date_field) + ')';
    if (req.query.date_from) { whereSql += ' AND (' + jp + ') >= ?'; params.push(String(req.query.date_from)); }
    if (req.query.date_to) { whereSql += ' AND (' + jp + ') <= ?'; params.push(String(req.query.date_to)); }
  }
  if (creator_id) { whereSql += ' AND lr.creator_id = ?'; params.push(creator_id); }
  if (date_from) { whereSql += ' AND substr(lr.created_at, 1, 10) >= ?'; params.push(String(date_from).slice(0, 10)); }
  if (date_to) { whereSql += ' AND substr(lr.created_at, 1, 10) <= ?'; params.push(String(date_to).slice(0, 10)); }

  const allowSorts = ['id', 'template_id', 'creator_id', 'created_at', 'updated_at'];
  const safeSort = allowSorts.includes(String(sort_by)) ? 'lr.' + String(sort_by) : 'lr.id';
  const safeOrder = String(sort_order).toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const records = db.prepare(`
    SELECT lr.*, lt.name as template_name, u.real_name as creator_name
    FROM ledger_records lr
    LEFT JOIN ledger_templates lt ON lr.template_id = lt.id
    LEFT JOIN users u ON lr.creator_id = u.id
    ${whereSql}
    ORDER BY ${safeSort} ${safeOrder}
    LIMIT ? OFFSET ?
  `).all(...params, parseInt(page_size), offset);

  records.forEach(r => {
    r.data = JSON.parse(r.data);
  });

  const total = db.prepare(`SELECT COUNT(*) as count FROM ledger_records lr ${whereSql}`).get(...params).count;

  res.json({ list: records, total: parseInt(total) });
});

router.post('/records/batch-delete', (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ message: '请先勾选要删除的记录' });
  }
  const idList = ids.filter(id => id != null && id !== '').map(id => Number(id)).filter(n => !isNaN(n) && n > 0);
  if (idList.length === 0) return res.status(400).json({ message: '没有有效的记录ID' });
  const placeholders = idList.map(() => '?').join(',');
  const txInfo = db.prepare(`SELECT COUNT(*) as c FROM ledger_records WHERE id IN (${placeholders})`).get(...idList);
  const deleted = txInfo ? (txInfo.c || 0) : 0;
  db.prepare(`DELETE FROM ledger_records WHERE id IN (${placeholders})`).run(...idList);
  if (typeof db._save === 'function') { try { db._save(); } catch (e) {} }
  addLog(req.user.id, '批量删除台账记录', '台账管理', `删除 ${idList.length} 条记录（实际删除 ${deleted} 条）`, req.ip);
  res.json({ message: `已删除 ${deleted} 条记录`, deleted: idList.length, ids: idList });
});

router.post('/records/batch-update', (req, res) => {
  const { ids = [], data_patch = {} } = req.body || {};
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ message: '请选择要修改的记录' });
  if (!data_patch || typeof data_patch !== 'object') return res.status(400).json({ message: '请提供要修改的字段 data_patch' });
  const validIds = ids.map(i => Number(i)).filter(n => !isNaN(n) && n > 0);
  if (validIds.length === 0) return res.status(400).json({ message: '无效的记录ID列表' });
  const placeholders = validIds.map(() => '?').join(',');
  const rows = db.prepare(`SELECT id, data FROM ledger_records WHERE id IN (${placeholders})`).all(...validIds);
  if (!rows || rows.length === 0) return res.status(400).json({ message: '未找到匹配的记录' });
  const updateStmt = db.prepare('UPDATE ledger_records SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
  let updated = 0;
  for (const r of rows) {
    try {
      let data = JSON.parse(r.data || '{}');
      Object.keys(data_patch).forEach(k => { data[k] = data_patch[k]; });
      updateStmt.run(JSON.stringify(data), r.id);
      updated++;
    } catch (e) { continue; }
  }
  if (typeof db._save === 'function') { try { db._save(); } catch (e) {} }
  const patchKeys = Object.keys(data_patch);
  addLog(req.user.id, '批量修改台账记录', '台账管理', `修改 ${updated} 条记录的字段：${patchKeys.join('、')}`, req.ip);
  res.json({ message: `已更新 ${updated} 条记录`, updated, ids: validIds });
});

router.post('/records/duplicate-check', (req, res) => {
  const { template_id, fields = [], strict = true } = req.body || {};
  if (!template_id) return res.status(400).json({ message: '请提供模板ID' });
  const tpl = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(template_id);
  if (!tpl) return res.status(404).json({ message: '模板不存在' });
  if (!Array.isArray(fields) || fields.length === 0) return res.status(400).json({ message: '请指定判重字段 fields' });
  const rows = db.prepare(`SELECT id, data FROM ledger_records WHERE template_id = ? ORDER BY id ASC`).all(template_id);
  const groups = new Map();
  const parsedRows = [];
  for (const r of rows) {
    try {
      const d = JSON.parse(r.data || '{}');
      let composite = fields.map(f => {
        const v = d[f];
        return (v === null || v === undefined) ? '' : String(v);
      }).join('||');
      const item = { id: r.id, data: d, key: composite };
      parsedRows.push(item);
      if (composite === '' && !strict) continue;
      if (!groups.has(composite)) groups.set(composite, []);
      groups.get(composite).push(item);
    } catch (e) {}
  }
  const duplicates = [];
  for (const key of groups.keys()) {
    const list = groups.get(key);
    if (list.length > 1) duplicates.push({
      composite_key: key,
      values: fields.map((f, idx) => {
        const parts = key.split('||');
        return { field: f, value: parts[idx] != null ? parts[idx] : '' };
      }),
      count: list.length,
      ids: list.map(i => i.id),
      records: list.map(i => ({ id: i.id, data: i.data })).slice(0, 200)
    });
  }
  res.json({
    template_id,
    template_name: tpl.name,
    total_records: rows.length,
    duplicate_fields: fields,
    total_duplicate_groups: duplicates.length,
    total_involved: duplicates.reduce((s, g) => s + g.count, 0),
    groups: duplicates
  });
});

router.post('/records/delete-all/:template_id', (req, res) => {
  const { template_id } = req.params;
  const tplIdNum = Number(template_id);
  if (!tplIdNum || isNaN(tplIdNum)) return res.status(400).json({ message: '模板ID无效' });
  const { confirm_name } = req.body || {};
  const template = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(tplIdNum);
  if (!template) return res.status(404).json({ message: '模板不存在' });
  if (!confirm_name || String(confirm_name).trim() !== String(template.name).trim()) {
    return res.status(400).json({ message: `请输入模板名称【${template.name}】二次确认` });
  }
  const cntInfo = db.prepare('SELECT COUNT(*) as c FROM ledger_records WHERE template_id = ?').get(tplIdNum);
  const total = cntInfo ? (cntInfo.c || 0) : 0;
  if (total === 0) {
    return res.json({ message: '当前模板下已没有任何记录', deleted: 0 });
  }
  db.prepare('DELETE FROM ledger_records WHERE template_id = ?').run(tplIdNum);
  if (typeof db._save === 'function') { try { db._save(); } catch (e) {} }
  addLog(req.user.id, '一键清空台账模板', '台账管理', `清空模板【${template.name}】下 ${total} 条全部记录`, req.ip);
  res.json({ message: `已清空模板【${template.name}】下的 ${total} 条记录`, deleted: total });
});

router.post('/records', (req, res) => {
  const { template_id, data } = req.body;
  
  if (!template_id || !data) {
    return res.status(400).json({ message: '请填写完整信息' });
  }

  const result = db.prepare(`
    INSERT INTO ledger_records (template_id, data, creator_id)
    VALUES (?, ?, ?)
  `).run(template_id, JSON.stringify(data), req.user.id);

  addLog(req.user.id, '创建台账记录', '台账管理', `创建记录ID: ${result.lastInsertRowid}`, req.ip);
  res.json({ message: '记录创建成功', id: result.lastInsertRowid });
});

router.put('/records/:id', (req, res) => {
  const { id } = req.params;
  const { data } = req.body;

  db.prepare(`
    UPDATE ledger_records SET data = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(JSON.stringify(data), id);

  addLog(req.user.id, '更新台账记录', '台账管理', `更新记录ID: ${id}`, req.ip);
  res.json({ message: '记录更新成功' });
});

router.delete('/records/:id', (req, res) => {
  const { id } = req.params;
  db.prepare('DELETE FROM ledger_records WHERE id = ?').run(id);
  addLog(req.user.id, '删除台账记录', '台账管理', `删除记录ID: ${id}`, req.ip);
  res.json({ message: '记录删除成功' });
});

router.get('/export/:template_id', (req, res) => {
  const { template_id } = req.params;
  
  const template = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(template_id);
  if (!template) {
    return res.status(404).json({ message: '模板不存在' });
  }

  const fields = JSON.parse(template.fields);
  const records = db.prepare(`
    SELECT lr.*, u.real_name as creator_name
    FROM ledger_records lr
    LEFT JOIN users u ON lr.creator_id = u.id
    WHERE lr.template_id = ?
    ORDER BY lr.id DESC
  `).all(template_id);

  const headers = ['ID', ...fields.map(f => f.label), '创建人', '创建时间', '更新时间'];
  const rows = records.map(r => {
    const data = JSON.parse(r.data);
    return [
      r.id,
      ...fields.map(f => data[f.key] != null ? data[f.key] : ''),
      r.creator_name || '',
      r.created_at,
      r.updated_at
    ];
  });

  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, template.name);

  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fileName = encodeURIComponent(`${template.name}_${Date.now()}.xlsx`);

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
  res.send(buffer);

  addLog(req.user.id, '导出台账', '台账管理', `导出模板: ${template.name}`, req.ip);
});

router.get('/import-template/:template_id', (req, res) => {
  const { template_id } = req.params;
  const template = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(template_id);
  if (!template) {
    return res.status(404).json({ message: '模板不存在' });
  }
  const fields = JSON.parse(template.fields);
  const headerRow = fields.map(f => {
    const base = f.label || f.key;
    if (f.required) return base + '（必填）';
    return base;
  });
  const descRow = fields.map(f => {
    if (f.type === 'select') return '下拉选项：' + (f.options ? f.options.join(' / ') : '');
    if (f.type === 'number') return '数字类型';
    if (f.type === 'date') return '日期类型（YYYY-MM-DD 或 Excel 日期格式）';
    if (f.type === 'textarea') return '文本（可多行）';
    return '文本类型';
  });
  const ws = XLSX.utils.aoa_to_sheet([headerRow, descRow]);
  const colWidths = fields.map(f => ({ wch: Math.max(12, (((f.label || f.key || '').length) + 4)) }));
  ws['!cols'] = colWidths;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '导入模板');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const fileName = encodeURIComponent(`${template.name}_导入模板_${Date.now()}.xlsx`);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileName}`);
  res.send(buffer);
});

function coerceValue(raw, field) {
  if (raw == null || raw === '') return '';
  const type = field && field.type ? field.type : 'text';
  if (type === 'number') {
    if (typeof raw === 'number') return raw;
    const n = Number(String(raw).replace(/,/g, '').trim());
    if (isNaN(n) || String(raw).trim() === '') return String(raw).trim();
    return n;
  }
  if (type === 'date') {
    if (raw instanceof Date) {
      const y = raw.getFullYear();
      const m = String(raw.getMonth() + 1).padStart(2, '0');
      const d = String(raw.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    if (typeof raw === 'number') {
      const d0 = new Date(Date.UTC(1899, 11, 30));
      const ms = Math.round((raw - 25569) * 86400 * 1000);
      const dt = new Date(d0.getTime() + ms);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const s = String(raw).trim();
    const m = s.match(/^(\d{4})[\-/](\d{1,2})[\-/](\d{1,2})/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    return s;
  }
  if (type === 'textarea' || type === 'text' || type === 'select') {
    return String(raw).trim();
  }
  return String(raw).trim();
}

router.post('/import/:template_id', importUpload.single('file'), (req, res) => {
  const { template_id } = req.params;
  const template = db.prepare('SELECT * FROM ledger_templates WHERE id = ?').get(template_id);
  const cleanup = () => {
    try {
      if (req.file && req.file.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch (e) {}
  };
  if (!template) { cleanup(); return res.status(404).json({ message: '模板不存在' }); }
  if (!req.file) { cleanup(); return res.status(400).json({ message: '请上传 Excel 文件' }); }
  const fields = JSON.parse(template.fields);
  const labelToField = new Map();
  const norm = (s) => String(s || '').replace(/[\s\u3000]/g, '').replace(/[（]/g, '(').replace(/[）]/g, ')').toLowerCase();
  const fuzzyMap = new Map();
  fields.forEach(f => {
    labelToField.set((f.label || '').trim(), f);
    labelToField.set((f.label || '').trim() + '（必填）', f);
    labelToField.set(String(f.key || '').trim(), f);
    const n1 = norm(f.label);
    if (n1) fuzzyMap.set(n1, f);
    const parts = (f.label || '').split(/\s*\/\s*/).map(s => s.trim()).filter(Boolean);
    parts.forEach(p => { const np = norm(p); if (np) fuzzyMap.set(np, f); });
    if (f.key) fuzzyMap.set(norm(f.key), f);
  });

  let wb;
  try {
    wb = XLSX.readFile(req.file.path, { cellDates: true });
  } catch (e) {
    cleanup();
    return res.status(400).json({ message: '无法解析 Excel，请确认文件格式正确（支持 .xlsx/.xls）', detail: String(e.message || e) });
  }
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) { cleanup(); return res.status(400).json({ message: 'Excel 中没有工作表' }); }
  const arrRaw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
  cleanup();
  if (!arrRaw || arrRaw.length < 2) {
    return res.status(400).json({ message: 'Excel 内容为空或格式不正确：至少要有 1 行表头 + 数据行' });
  }

  let arr = arrRaw;
  let headerRow = arr[0] || [];
  {
    let bestIdx = 0;
    let best = (headerRow || []).filter(c => c != null && String(c).trim() !== '').length;
    for (let i = 1; i < Math.min(arrRaw.length, 10); i++) {
      const cnt = (arrRaw[i] || []).filter(c => c != null && String(c).trim() !== '').length;
      if (cnt > best + 2) { best = cnt; bestIdx = i; }
    }
    if (bestIdx !== 0) {
      headerRow = arrRaw[bestIdx] || [];
      arr = arrRaw.slice(bestIdx);
    }
  }

  const idxFieldList = [];
  headerRow.forEach((col, i) => {
    const clean = (col == null ? '' : String(col)).trim().replace(/（必填）$/, '').replace(/\(必填\)$/, '');
    if (!clean) { idxFieldList.push(null); return; }
    let f = labelToField.get(clean) || labelToField.get(clean + '（必填）') || null;
    if (!f) {
      const nc = norm(clean);
      if (nc) {
        f = fuzzyMap.get(nc) || null;
        if (!f) {
          for (const [k, cand] of fuzzyMap) {
            if (!f && (k === nc || k.indexOf(nc) !== -1 || nc.indexOf(k) !== -1)) f = cand;
          }
        }
      }
    }
    idxFieldList.push(f || null);
  });

  const matchedCount = idxFieldList.filter(Boolean).length;
  if (matchedCount === 0) {
    return res.status(400).json({
      message: '未匹配到任何表头。请先点“下载导入模板”对照填写，或把 Excel 第一行列名与模板字段名一致。当前模板字段：' + fields.map(f => f.label).join(' / '),
      template_fields: fields.map(f => f.label)
    });
  }

  const requiredFields = fields.filter(f => f.required);
  const BATCH = 500;
  const totalDataRows = arr.length - 1;
  let success = 0;
  const failures = [];
  const makeInsert = () => db.prepare('INSERT INTO ledger_records (template_id, data, creator_id) VALUES (?, ?, ?)');
  let insertStmt = makeInsert();
  const saveAndRenew = () => {
    if (typeof db._save === 'function') {
      try { db._save(); } catch (e) {}
    }
    insertStmt = makeInsert();
  };
  const now = Date.now();
  try {
    for (let start = 1; start < arr.length; start++) {
      const row = arr[start];
      if (!row || row.every(c => c == null || String(c).trim() === '')) continue;
      const excelRowNo = start + 1;
      const payload = {};
      let valid = true;
      let firstErr = null;
      idxFieldList.forEach((f, i) => {
        if (!f) return;
        const v = coerceValue(row[i], f);
        payload[f.key] = v;
      });
      requiredFields.forEach(rf => {
        const v = payload[rf.key];
        if (v == null || v === '') {
          valid = false;
          if (!firstErr) firstErr = '缺少必填字段【' + rf.label + '】';
        }
      });
      if (!valid) {
        failures.push({ row: excelRowNo, reason: firstErr });
        continue;
      }
      if (Object.keys(payload).length === 0) {
        failures.push({ row: excelRowNo, reason: '整行无法解析' });
        continue;
      }
      try {
        insertStmt.run(template_id, JSON.stringify(payload), req.user.id);
        success++;
      } catch (e) {
        failures.push({ row: excelRowNo, reason: 'DB错误：' + String(e.message || e) });
      }
      if (success % BATCH === 0) saveAndRenew();
    }
    saveAndRenew();
  } catch (outerErr) {
    return res.status(500).json({ message: '导入过程出错：' + String(outerErr.message || outerErr) });
  }
  const duration = Date.now() - now;
  addLog(req.user.id, '批量导入台账', '台账管理', `模板【${template.name}】成功${success}条，失败${failures.length}条`, req.ip);
  res.json({
    message: `导入完成：成功 ${success} 条，失败 ${failures.length} 条`,
    total: totalDataRows,
    success,
    failed: failures.length,
    matched_columns: matchedCount,
    duration_ms: duration,
    failures: failures.slice(0, 200),
    total_failures: failures.length
  });
});

module.exports = router;
