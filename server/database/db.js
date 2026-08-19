const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const dbDir = path.join(__dirname);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const dbPath = path.join(dbDir, 'data.db');

let SQL, dbHandle;

function saveDatabase() {
  try {
    const data = dbHandle.export();
    const buffer = Buffer.from(data, data.buffer, data.byteOffset, data.byteLength);
    const tmp = dbPath + '.tmp';
    try {
      fs.writeFileSync(tmp, buffer);
      try { fs.renameSync(tmp, dbPath); }
      catch (renameErr) {
        try { fs.unlinkSync(tmp); } catch (_) {}
        fs.writeFileSync(dbPath, buffer);
      }
    } catch (eTmp) {
      fs.writeFileSync(dbPath, buffer);
    }
  } catch (e) {
    console.error('[sql.js] saveDatabase failed:', e.message, '|path=', dbPath);
  }
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveDatabase();
  }, 120);
}

function wrapPrepare(sql) {
  const stmt = dbHandle.prepare(sql);
  return {
    run(...args) {
      stmt.run(args);
      scheduleSave();
      const info = dbHandle.exec('SELECT last_insert_rowid() as lid, changes() as ch');
      const row = info && info[0] && info[0].values && info[0].values[0] ? info[0].values[0] : [];
      return {
        lastInsertRowid: row[0] != null ? row[0] : null,
        changes: row[1] != null ? row[1] : 0
      };
    },
    get(...args) {
      stmt.bind(args);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      stmt.reset();
      return rows[0] != null ? rows[0] : undefined;
    },
    all(...args) {
      stmt.bind(args);
      const rows = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      stmt.reset();
      return rows;
    }
  };
}

function createDbApi() {
  return {
    prepare(sql) {
      return wrapPrepare(sql);
    },
    exec(sql) {
      dbHandle.exec(sql);
      scheduleSave();
    },
    pragma(expr) {
      const m = /^(\w+)\s*=\s*(.+)$/.exec(expr.trim());
      if (m) {
        try { dbHandle.exec(`PRAGMA ${m[1]} = ${m[2]}`); } catch (e) {}
      }
      scheduleSave();
    },
    close() {
      saveDatabase();
      try { dbHandle.close(); } catch (e) {}
    },
    _handle: dbHandle,
    _save: saveDatabase
  };
}

let db = null;

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      real_name TEXT,
      role TEXT DEFAULT 'user',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS file_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      parent_id INTEGER DEFAULT 0,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      original_name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER DEFAULT 0,
      file_type TEXT,
      category_id INTEGER,
      description TEXT,
      tags TEXT,
      content TEXT,
      is_text INTEGER DEFAULT 0,
      is_folder INTEGER DEFAULT 0,
      folder_structure TEXT,
      folder_file_count INTEGER DEFAULT 0,
      storage_mode TEXT DEFAULT 'disk',
      uploader_id INTEGER,
      uploader_name TEXT,
      download_count INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES file_categories(id),
      FOREIGN KEY (uploader_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS ledger_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      fields TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ledger_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id INTEGER,
      data TEXT NOT NULL,
      creator_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (template_id) REFERENCES ledger_templates(id),
      FOREIGN KEY (creator_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS operation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      module TEXT,
      detail TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_suffix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes TEXT DEFAULT '["*"]',
      expires_at DATETIME,
      last_used_at DATETIME,
      revoked_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  const addColumnIfNotExists = (table, column, definition) => {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } catch (e) {}
  };
  addColumnIfNotExists('files', 'content', 'TEXT');
  addColumnIfNotExists('files', 'is_text', 'INTEGER DEFAULT 0');
  addColumnIfNotExists('files', 'is_folder', 'INTEGER DEFAULT 0');
  addColumnIfNotExists('files', 'folder_structure', 'TEXT');
  addColumnIfNotExists('files', 'storage_mode', "TEXT DEFAULT 'disk'");

  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (!userCount || userCount.count === 0) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync('admin123', salt);
    db.prepare(`
      INSERT INTO users (username, password, real_name, role)
      VALUES (?, ?, ?, ?)
    `).run('admin', hash, '系统管理员', 'admin');
    console.log('默认管理员已创建: admin / admin123');
  }

  const categoryCount = db.prepare('SELECT COUNT(*) as count FROM file_categories').get();
  if (!categoryCount || categoryCount.count === 0) {
    const insertCategory = db.prepare('INSERT INTO file_categories (name, description, sort_order) VALUES (?, ?, ?)');
    insertCategory.run('文字笔记', '纯文字记录、笔记、备忘', 0);
    insertCategory.run('合同文件', '各类合同协议文档', 1);
    insertCategory.run('财务报表', '财务相关报表和数据', 2);
    insertCategory.run('项目资料', '项目相关文档资料', 3);
    insertCategory.run('行政文档', '行政办公类文档', 4);
  } else {
    const textCat = db.prepare('SELECT id FROM file_categories WHERE name = ?').get('文字笔记');
    if (!textCat) {
      db.prepare('INSERT INTO file_categories (name, description, sort_order) VALUES (?, ?, ?)').run('文字笔记', '纯文字记录、笔记、备忘', 0);
    }
  }

  const upsertTemplate = (name, description, fieldsArr, options) => {
    const forceUpdate = !!(options && options.forceUpdate);
    const row = db.prepare('SELECT id, fields FROM ledger_templates WHERE name = ?').get(name);
    if (!row) {
      db.prepare('INSERT INTO ledger_templates (name, description, fields) VALUES (?, ?, ?)')
        .run(name, description, JSON.stringify(fieldsArr));
      return { changed: true, mode: 'insert' };
    }
    if (!forceUpdate) return { changed: false, mode: 'skip' };
    db.prepare('UPDATE ledger_templates SET fields = ?, description = ? WHERE id = ?')
      .run(JSON.stringify(fieldsArr), description, row.id);
    return { changed: true, mode: 'update' };
  };

  const templateCount = db.prepare('SELECT COUNT(*) as count FROM ledger_templates').get();
  if (!templateCount || templateCount.count === 0) {
    upsertTemplate(
      '办公用品台账',
      '记录办公用品的入库和领用',
      [
        { key: 'name', label: '物品名称', type: 'text', required: true },
        { key: 'spec', label: '规格型号', type: 'text', required: false },
        { key: 'quantity', label: '数量', type: 'number', required: true },
        { key: 'unit', label: '单位', type: 'text', required: true },
        { key: 'receiver', label: '领用人', type: 'text', required: false },
        { key: 'date', label: '日期', type: 'date', required: true },
        { key: 'remark', label: '备注', type: 'textarea', required: false }
      ],
      { forceUpdate: false }
    );
    upsertTemplate(
      '固定资产台账',
      '记录固定资产信息',
      [
        { key: 'asset_no', label: '资产编号', type: 'text', required: true },
        { key: 'name', label: '资产名称', type: 'text', required: true },
        { key: 'brand', label: '品牌型号', type: 'text', required: false },
        { key: 'purchase_date', label: '购置日期', type: 'date', required: true },
        { key: 'amount', label: '购置金额', type: 'number', required: true },
        { key: 'user', label: '使用人', type: 'text', required: false },
        { key: 'location', label: '存放地点', type: 'text', required: false },
        { key: 'remark', label: '备注', type: 'textarea', required: false }
      ],
      { forceUpdate: false }
    );
    upsertTemplate(
      '合同管理台账',
      '记录合同签署和执行情况',
      [
        { key: 'contract_no', label: '合同编号', type: 'text', required: true },
        { key: 'name', label: '合同名称', type: 'text', required: true },
        { key: 'party_a', label: '甲方', type: 'text', required: true },
        { key: 'party_b', label: '乙方', type: 'text', required: true },
        { key: 'sign_date', label: '签署日期', type: 'date', required: true },
        { key: 'amount', label: '合同金额', type: 'number', required: false },
        { key: 'expire_date', label: '到期日期', type: 'date', required: false },
        { key: 'status', label: '状态', type: 'select', options: ['执行中', '已完成', '已终止'], required: true },
        { key: 'remark', label: '备注', type: 'textarea', required: false }
      ],
      { forceUpdate: false }
    );
  }

  let addedCount = 0;
  let updatedCount = 0;
  const r1 = upsertTemplate(
    '物料台账',
    '备品备件/光缆/水晶头等物料的入库、出库、盘点、调拨管理（对应 物料台账.xlsx，必填最小集：编码 / 物料，方便按物料条目识别）',
    [
      { key: 'city', label: '地市', type: 'text', required: false },
      { key: 'district', label: '区县', type: 'text', required: false },
      { key: 'major', label: '专业', type: 'text', required: false },
      { key: 'warehouse', label: '暂存点', type: 'text', required: false },
      { key: 'code', label: '编码', type: 'text', required: true },
      { key: 'material', label: '物料', type: 'text', required: true },
      { key: 'in_qty', label: '入库数量', type: 'number', required: false },
      { key: 'pending_qty', label: '待反馈数量', type: 'number', required: false },
      { key: 'used_qty', label: '已使用数量', type: 'number', required: false },
      { key: 'out_waste_qty', label: '出库废料数量', type: 'number', required: false },
      { key: 'out_left_qty', label: '出库余料数量', type: 'number', required: false },
      { key: 'check_waste_qty', label: '盘点废料数量', type: 'number', required: false },
      { key: 'check_inc_qty', label: '盘点增加数量', type: 'number', required: false },
      { key: 'transfer_in', label: '调入', type: 'number', required: false },
      { key: 'transfer_out', label: '调出', type: 'number', required: false },
      { key: 'remark', label: '备注', type: 'textarea', required: false }
    ],
    { forceUpdate: true }
  );
  if (r1.mode === 'insert') addedCount++;
  if (r1.mode === 'update') updatedCount++;

  const r2 = upsertTemplate(
    '终端台账',
    '机顶盒/光猫/企业网关等终端资产的入库、状态、仓库、人员管理（对应 终端台账.xlsx，38 列完整支持，必填最小集：资产Id / 终端SN）',
    [
      { key: 'asset_id', label: '资产Id', type: 'text', required: true },
      { key: 'terminal_sn', label: '终端SN', type: 'text', required: true },
      { key: 'stb_id', label: 'STB_ID', type: 'text', required: false },
      { key: 'terminal_mac', label: '终端MAC', type: 'text', required: false },
      { key: 'cmei', label: 'CMEI', type: 'text', required: false },
      { key: 'box_no', label: '箱号', type: 'text', required: false },
      { key: 'biz_type', label: '业务类型', type: 'text', required: false },
      { key: 'terminal_source', label: '终端来源', type: 'text', required: false },
      { key: 'stb_mac', label: '机顶盒mac', type: 'text', required: false },
      { key: 'model_name', label: '型号名称', type: 'text', required: false },
      { key: 'model_code', label: '型号编码', type: 'text', required: false },
      { key: 'vendor', label: '终端厂商', type: 'text', required: false },
      { key: 'wifi_mode', label: 'WIFI模式', type: 'text', required: false },
      { key: 'type_name', label: '类型名称', type: 'text', required: false },
      { key: 'type_code', label: '类型编码', type: 'text', required: false },
      { key: 'in_time', label: '入库时间', type: 'date', required: false },
      { key: 'data_source', label: '数据来源', type: 'text', required: false },
      { key: 'warehouse', label: '所属仓库', type: 'text', required: false },
      { key: 'biz_account', label: '业务账号', type: 'text', required: false },
      { key: 'terminal_status', label: '终端状态', type: 'select', options: ['遗失未赔付', '预占', '在用', '闲置', '故障', '报废', '归还', '其他'], required: false },
      { key: 'stock_location', label: '库存位置', type: 'text', required: false },
      { key: 'is_fault', label: '是否故障', type: 'select', options: ['否', '是'], required: false },
      { key: 'installer', label: '装维人员', type: 'text', required: false },
      { key: 'is_refurbish', label: '是否翻新', type: 'select', options: ['否', '是'], required: false },
      { key: 'use_flag', label: '使用标记', type: 'text', required: false },
      { key: 'lost_type', label: '遗失类型', type: 'text', required: false },
      { key: 'workorder_no', label: '放装工单编号', type: 'text', required: false },
      { key: 'broadband_account', label: '宽带账号', type: 'text', required: false },
      { key: 'status', label: '状态', type: 'text', required: false },
      { key: 'creator', label: '创建人', type: 'text', required: false },
      { key: 'create_time', label: '创建时间', type: 'date', required: false },
      { key: 'city', label: '地市', type: 'text', required: false },
      { key: 'district', label: '区县', type: 'text', required: false },
      { key: 'org', label: '所属机构', type: 'text', required: false },
      { key: 'asset_category', label: '资产分类', type: 'text', required: false },
      { key: 'warranty', label: '保内/保外', type: 'select', options: ['保内', '保外'], required: false },
      { key: 'stock_age', label: '库龄', type: 'number', required: false },
      { key: 'operate_time', label: '操作时间', type: 'date', required: false },
      { key: 'remark', label: '备注', type: 'textarea', required: false }
    ],
    { forceUpdate: true }
  );
  if (r2.mode === 'insert') addedCount++;
  if (r2.mode === 'update') updatedCount++;

  const r3 = upsertTemplate(
    '供应链物资台账',
    '供应链物资的入库明细（2022.8.1-2024.8.1 / 2024.8.1-2026.8.1）+ 库存明细报表（2026-06-24 快照）统一管理。必填最小集：物料描述；入库 12 列 + 库存 13 列 全部可选，三个文件可分别导入（未匹配的列自动忽略）。',
    [
      { key: 'material_code', label: '物料编码', type: 'text', required: false },
      { key: 'material_desc', label: '物料描述', type: 'text', required: true },
      { key: 'material_ext_code', label: '物料扩展编码', type: 'text', required: false },
      { key: 'material_ext_desc', label: '物料扩展描述', type: 'text', required: false },

      { key: 'in_type', label: '入库类型', type: 'text', required: false },
      { key: 'qty', label: '数量（入库/当前）', type: 'number', required: false },
      { key: 'budget_project_name', label: '预算/项目名称 / 项目/预算名称', type: 'text', required: false },
      { key: 'product_name', label: '产品名称', type: 'text', required: false },
      { key: 'apply_no', label: '申请单号', type: 'text', required: false },

      { key: 'stock_org', label: '库存组织', type: 'text', required: false },
      { key: 'receive_warehouse_name', label: '接收仓库名称', type: 'text', required: false },
      { key: 'sub_warehouse_code', label: '子库编码', type: 'text', required: false },
      { key: 'sub_warehouse_name', label: '子库名称', type: 'text', required: false },

      { key: 'stock_qty', label: '库存量', type: 'number', required: false },
      { key: 'occupy_qty', label: '占用量', type: 'number', required: false },
      { key: 'available_qty', label: '可用量', type: 'number', required: false },
      { key: 'material_category', label: '物资小类', type: 'text', required: false },
      { key: 'volume_per', label: '单物料体积', type: 'number', required: false },
      { key: 'weight_per', label: '单物料重量', type: 'number', required: false },
      { key: 'share_flag', label: '共享标识', type: 'select', options: ['是', '否'], required: false },
      { key: 'share_qty', label: '共享数量', type: 'number', required: false },
      { key: 'transfer_in_transit', label: '调拨在途', type: 'number', required: false },

      { key: 'remark', label: '备注', type: 'textarea', required: false }
    ],
    { forceUpdate: true }
  );
  if (r3.mode === 'insert') addedCount++;
  if (r3.mode === 'update') updatedCount++;

  if (addedCount > 0 || updatedCount > 0) {
    console.log('[Migration] 台账模板同步：新增 ' + addedCount + ' 个，覆盖更新 ' + updatedCount + ' 个（物料台账 / 终端台账 / 供应链物资台账）');
  }
}

async function bootstrap() {
  SQL = await initSqlJs();
  let loaded = false;
  if (fs.existsSync(dbPath)) {
    try {
      const buffer = fs.readFileSync(dbPath);
      dbHandle = new SQL.Database(new Uint8Array(buffer));
      loaded = true;
    } catch (e) {
      console.warn('[sql.js] 读取 data.db 失败，新建数据库：', e.message);
      dbHandle = new SQL.Database();
    }
  } else {
    dbHandle = new SQL.Database();
  }
  try { dbHandle.exec('PRAGMA foreign_keys = ON'); } catch (e) {}
  try { dbHandle.exec("PRAGMA journal_mode = DELETE"); } catch (e) {}

  db = createDbApi();
  initDatabase();
  saveDatabase();

  setInterval(() => {
    saveDatabase();
  }, 2000).unref?.();

  process.on('beforeExit', () => saveDatabase());
  process.on('exit', () => { try { saveDatabase(); } catch (e) {} });
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => { try { saveDatabase(); process.exit(0); } catch (e) { process.exit(0); } });
  }
}

const readyPromise = bootstrap();
const readyFn = () => readyPromise;

const dbProxy = new Proxy({}, {
  get(_target, prop) {
    if (prop === 'then' || prop === 'catch' || prop === 'finally') {
      return readyPromise[prop].bind(readyPromise);
    }
    if (prop === 'ready') {
      return readyFn;
    }
    if (!db) {
      throw new Error('数据库尚未初始化完成，请在启动时等待 sql.js 就绪');
    }
    const value = db[prop];
    return typeof value === 'function' ? value.bind(db) : value;
  }
});
dbProxy.ready = readyFn;

module.exports = dbProxy;
