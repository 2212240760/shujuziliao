const express = require('express');
const crypto = require('crypto');
const db = require('../database/db');
const { authMiddleware, addLog } = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware);

const SCOPES_OPTIONS = [
  { value: '*', label: '全部（可访问项目下全部资源）' },
  { value: 'read', label: '只读（仅可 GET 查询类接口）' },
  { value: 'write', label: '读写（可访问全部查询和写入接口）' }
];

const generateApiKey = () => {
  const rand = crypto.randomBytes(32).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
  return 'sk-' + rand;
};

const sha256Hex = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const scopeToLabel = (scopes) => {
  if (scopes && Array.isArray(scopes) && scopes.includes('*')) return '全部';
  if (scopes && Array.isArray(scopes) && scopes.includes('write')) return '读写';
  if (scopes && Array.isArray(scopes) && scopes.includes('read')) return '只读';
  return '未知';
};

router.get('/', (req, res) => {
  const user = req.user;
  const isAdmin = user.role === 'admin';
  let rows;
  if (isAdmin) {
    rows = db.prepare(`
      SELECT ak.*, u.username as owner_username, u.real_name as owner_real_name
      FROM api_keys ak LEFT JOIN users u ON u.id = ak.user_id
      ORDER BY ak.id DESC
    `).all();
  } else {
    rows = db.prepare(`
      SELECT ak.*, u.username as owner_username, u.real_name as owner_real_name
      FROM api_keys ak LEFT JOIN users u ON u.id = ak.user_id
      WHERE ak.user_id = ?
      ORDER BY ak.id DESC
    `).all(user.id);
  }
  const list = rows.map(r => {
    let scopes;
    try { scopes = JSON.parse(r.scopes || '[]'); } catch (e) { scopes = []; }
    const now = new Date();
    const isExpired = !!r.expires_at && new Date(r.expires_at).getTime() < now.getTime();
    const isRevoked = !!r.revoked_at;
    return {
      id: r.id,
      user_id: r.user_id,
      owner: r.owner_real_name || r.owner_username,
      name: r.name,
      masked_key: r.key_prefix + '...' + r.key_suffix,
      key_prefix: r.key_prefix,
      key_suffix: r.key_suffix,
      scopes,
      scope_label: scopeToLabel(scopes),
      expires_at: r.expires_at,
      last_used_at: r.last_used_at,
      revoked_at: r.revoked_at,
      created_at: r.created_at,
      status: isRevoked ? 'revoked' : (isExpired ? 'expired' : 'active')
    };
  });
  res.json({ list, scopes_options: SCOPES_OPTIONS });
});

router.post('/', (req, res) => {
  const user = req.user;
  const {
    name,
    scopes = ['*'],
    expires_days,
    expires_at = null,
    target_user_id = null
  } = req.body;
  if (!name || String(name).trim() === '') {
    return res.status(400).json({ message: '请填写 API Key 名称' });
  }
  if (!Array.isArray(scopes) || scopes.length === 0) {
    return res.status(400).json({ message: '请选择至少一种权限' });
  }
  const validScopes = new Set(SCOPES_OPTIONS.map(o => o.value));
  const finalScopes = scopes.filter(s => validScopes.has(String(s)));
  if (finalScopes.length === 0) finalScopes.push('*');

  let ownerId = user.id;
  if (target_user_id != null && target_user_id !== '' && user.role === 'admin') {
    const t = Number(target_user_id);
    if (!isNaN(t) && t > 0) {
      const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(t);
      if (exists) ownerId = t;
    }
  }

  let finalExpiresAt = expires_at;
  if (!finalExpiresAt && expires_days != null) {
    const d = Number(expires_days);
    if (!isNaN(d) && d > 0) {
      const dt = new Date(Date.now() + d * 86400000);
      finalExpiresAt = dt.toISOString().replace('T', ' ').slice(0, 19);
    }
  }

  const fullKey = generateApiKey();
  const hash = sha256Hex(fullKey);
  const prefix = fullKey.slice(0, 8);
  const suffix = fullKey.slice(-4);

  const result = db.prepare(`
    INSERT INTO api_keys (user_id, name, key_prefix, key_suffix, key_hash, scopes, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(ownerId, String(name).trim(), prefix, suffix, hash, JSON.stringify(finalScopes), finalExpiresAt);

  addLog(user.id, '创建API Key', 'API Key管理',
    `创建名称【${name}】，Key前缀 ${prefix}，归属用户ID ${ownerId}`, req.ip);

  res.json({
    message: 'API Key 创建成功，请妥善保管，仅此一次显示明文',
    id: result.lastInsertRowid,
    name: String(name).trim(),
    api_key: fullKey,
    key_prefix: prefix,
    key_suffix: suffix,
    masked_key: prefix + '...' + suffix,
    scopes: finalScopes,
    scope_label: scopeToLabel(finalScopes),
    expires_at: finalExpiresAt,
    created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
  });
});

router.delete('/:id', (req, res) => {
  const user = req.user;
  const id = Number(req.params.id);
  if (!id || id <= 0 || isNaN(id)) {
    return res.status(400).json({ message: '无效的 API Key ID' });
  }
  const row = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ message: 'API Key 不存在' });
  if (user.role !== 'admin' && row.user_id !== user.id) {
    return res.status(403).json({ message: '无权撤销该 API Key' });
  }
  if (row.revoked_at) {
    return res.status(400).json({ message: '该 API Key 已被撤销' });
  }
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ?').run(now, id);
  addLog(user.id, '撤销API Key', 'API Key管理',
    `撤销名称【${row.name}】，前缀 ${row.key_prefix}`, req.ip);
  res.json({ message: 'API Key 已撤销', revoked_at: now, id });
});

module.exports = { router, sha256Hex };
