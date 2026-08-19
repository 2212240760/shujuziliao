const express = require('express');
const db = require('../database/db');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

const router = express.Router();

router.use(authMiddleware, adminMiddleware);

router.get('/', (req, res) => {
  const { page = 1, page_size = 20, keyword = '', module = '' } = req.query;
  const offset = (page - 1) * page_size;
  
  let whereSql = 'WHERE 1=1';
  const params = [];
  
  if (keyword) {
    whereSql += ' AND (ol.detail LIKE ? OR u.username LIKE ? OR u.real_name LIKE ?)';
    params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`);
  }
  if (module) {
    whereSql += ' AND ol.module = ?';
    params.push(module);
  }

  const logs = db.prepare(`
    SELECT ol.*, u.username, u.real_name
    FROM operation_logs ol
    LEFT JOIN users u ON ol.user_id = u.id
    ${whereSql}
    ORDER BY ol.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, parseInt(page_size), offset);

  const total = db.prepare(`SELECT COUNT(*) as count FROM operation_logs ol ${whereSql}`).get(...params).count;

  res.json({ list: logs, total: parseInt(total) });
});

router.get('/stats', (req, res) => {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  const fileCount = db.prepare('SELECT COUNT(*) as count FROM files').get().count;
  const recordCount = db.prepare('SELECT COUNT(*) as count FROM ledger_records').get().count;
  const templateCount = db.prepare('SELECT COUNT(*) as count FROM ledger_templates').get().count;

  const recentLogs = db.prepare(`
    SELECT ol.*, u.real_name
    FROM operation_logs ol
    LEFT JOIN users u ON ol.user_id = u.id
    ORDER BY ol.id DESC
    LIMIT 10
  `).all();

  res.json({
    stats: { userCount, fileCount, recordCount, templateCount },
    recentLogs
  });
});

module.exports = router;
