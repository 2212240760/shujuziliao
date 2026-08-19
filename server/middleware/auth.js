const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../database/db');

const JWT_SECRET = process.env.JWT_SECRET || 'data-management-system-secret-key-2024';

function generateToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

const sha256Hex = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const SAFE_READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function tryApiKeyAuth(req) {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 10) return null;
  const hash = sha256Hex(apiKey);
  const row = db.prepare(`
    SELECT ak.*, u.username, u.real_name, u.role
    FROM api_keys ak LEFT JOIN users u ON u.id = ak.user_id
    WHERE ak.key_hash = ?
  `).get(hash);
  if (!row) return { error: 401, message: 'API Key 无效' };
  if (row.revoked_at) return { error: 401, message: '该 API Key 已撤销' };
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return { error: 401, message: '该 API Key 已过期' };
  }
  let scopes;
  try { scopes = JSON.parse(row.scopes || '[]'); } catch (e) { scopes = []; }
  const isRead = scopes.includes('read');
  const isAll = scopes.includes('*');
  const isWrite = scopes.includes('write');
  if (!isAll && !isWrite && isRead && !SAFE_READ_METHODS.has(req.method)) {
    return { error: 403, message: '当前 API Key 为只读权限，禁止写入操作' };
  }
  if (!isAll && !isRead && !isWrite) {
    return { error: 403, message: '当前 API Key 无有效权限' };
  }
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now, row.id);
  return {
    ok: true,
    user: {
      id: row.user_id,
      username: row.username,
      real_name: row.real_name,
      role: row.role || 'user'
    },
    api_key_id: row.id,
    api_key_name: row.name,
    api_key_scopes: scopes
  };
}

function authMiddleware(req, res, next) {
  const apiKeyResult = tryApiKeyAuth(req);
  if (apiKeyResult && apiKeyResult.ok) {
    req.user = apiKeyResult.user;
    req.authVia = 'api_key';
    req.api_key_id = apiKeyResult.api_key_id;
    req.api_key_name = apiKeyResult.api_key_name;
    req.api_key_scopes = apiKeyResult.api_key_scopes;
    return next();
  }
  if (apiKeyResult && apiKeyResult.error) {
    return res.status(apiKeyResult.error).json({ message: apiKeyResult.message });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: '未提供认证令牌（需要 Bearer Token 或 X-API-Key Header）' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT id, username, real_name, role FROM users WHERE id = ?').get(decoded.id);
    if (!user) {
      return res.status(401).json({ message: '用户不存在' });
    }
    req.user = user;
    req.authVia = 'jwt';
    next();
  } catch (error) {
    return res.status(401).json({ message: '认证令牌无效或已过期' });
  }
}

function adminMiddleware(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: '需要管理员权限' });
  }
  next();
}

function addLog(userId, action, module, detail, ip) {
  try {
    db.prepare(`
      INSERT INTO operation_logs (user_id, action, module, detail, ip_address)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, action, module, detail, ip || '');
  } catch (e) {
    console.error('记录日志失败:', e);
  }
}

module.exports = {
  generateToken,
  authMiddleware,
  adminMiddleware,
  addLog,
  JWT_SECRET
};
