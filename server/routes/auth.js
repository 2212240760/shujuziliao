const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../database/db');
const { generateToken, authMiddleware, addLog } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ message: '请输入用户名和密码' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) {
    return res.status(401).json({ message: '用户名或密码错误' });
  }

  const isValid = bcrypt.compareSync(password, user.password);
  if (!isValid) {
    return res.status(401).json({ message: '用户名或密码错误' });
  }

  const token = generateToken(user);
  addLog(user.id, '登录', '认证', `用户 ${user.username} 登录成功`, req.ip);

  res.json({
    message: '登录成功',
    token,
    user: {
      id: user.id,
      username: user.username,
      real_name: user.real_name,
      role: user.role
    }
  });
});

router.post('/logout', authMiddleware, (req, res) => {
  addLog(req.user.id, '登出', '认证', `用户 ${req.user.username} 登出`, req.ip);
  res.json({ message: '登出成功' });
});

router.get('/profile', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, username, real_name, role, created_at FROM users WHERE id = ?').get(req.user.id);
  res.json(user);
});

router.put('/password', authMiddleware, (req, res) => {
  const { old_password, new_password } = req.body;
  
  if (!old_password || !new_password) {
    return res.status(400).json({ message: '请输入原密码和新密码' });
  }

  if (new_password.length < 6) {
    return res.status(400).json({ message: '新密码长度至少6位' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const isValid = bcrypt.compareSync(old_password, user.password);
  if (!isValid) {
    return res.status(400).json({ message: '原密码错误' });
  }

  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(new_password, salt);
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hash, req.user.id);
  
  addLog(req.user.id, '修改密码', '认证', '修改个人密码', req.ip);
  res.json({ message: '密码修改成功' });
});

module.exports = router;
