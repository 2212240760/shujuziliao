const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../database/db');
const { authMiddleware, adminMiddleware, addLog } = require('../middleware/auth');

const router = express.Router();

router.use(authMiddleware);

router.get('/', adminMiddleware, (req, res) => {
  const { page = 1, page_size = 10, keyword = '' } = req.query;
  const offset = (page - 1) * page_size;
  
  let whereSql = '';
  const params = [];
  if (keyword) {
    whereSql = 'WHERE username LIKE ? OR real_name LIKE ?';
    params.push(`%${keyword}%`, `%${keyword}%`);
  }

  const users = db.prepare(`
    SELECT id, username, real_name, role, created_at
    FROM users ${whereSql}
    ORDER BY id DESC
    LIMIT ? OFFSET ?
  `).all(...params, parseInt(page_size), offset);

  const total = db.prepare(`SELECT COUNT(*) as count FROM users ${whereSql}`).get(...params).count;

  res.json({ list: users, total: parseInt(total) });
});

router.post('/', adminMiddleware, (req, res) => {
  const { username, password, real_name, role = 'user' } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ message: '请填写用户名和密码' });
  }

  if (password.length < 6) {
    return res.status(400).json({ message: '密码长度至少6位' });
  }

  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) {
    return res.status(400).json({ message: '用户名已存在' });
  }

  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(password, salt);

  const result = db.prepare(`
    INSERT INTO users (username, password, real_name, role)
    VALUES (?, ?, ?, ?)
  `).run(username, hash, real_name || '', role);

  addLog(req.user.id, '创建用户', '用户管理', `创建用户: ${username}`, req.ip);
  res.json({ message: '用户创建成功', id: result.lastInsertRowid });
});

router.put('/:id', adminMiddleware, (req, res) => {
  const { id } = req.params;
  const { real_name, role, password } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) {
    return res.status(404).json({ message: '用户不存在' });
  }

  let sql = 'UPDATE users SET real_name = ?, role = ?';
  const params = [
    real_name !== undefined ? real_name : user.real_name,
    role !== undefined ? role : user.role
  ];

  if (password) {
    if (password.length < 6) {
      return res.status(400).json({ message: '密码长度至少6位' });
    }
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);
    sql += ', password = ?';
    params.push(hash);
  }

  sql += ' WHERE id = ?';
  params.push(id);
  db.prepare(sql).run(...params);

  addLog(req.user.id, '更新用户', '用户管理', `更新用户: ${user.username}`, req.ip);
  res.json({ message: '用户更新成功' });
});

router.delete('/:id', adminMiddleware, (req, res) => {
  const { id } = req.params;
  
  if (parseInt(id) === req.user.id) {
    return res.status(400).json({ message: '不能删除当前登录用户' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) {
    return res.status(404).json({ message: '用户不存在' });
  }

  if (user.role === 'admin') {
    const adminCount = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get().count;
    if (adminCount <= 1) {
      return res.status(400).json({ message: '至少保留一个管理员账号' });
    }
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  addLog(req.user.id, '删除用户', '用户管理', `删除用户: ${user.username}`, req.ip);
  res.json({ message: '用户删除成功' });
});

module.exports = router;
