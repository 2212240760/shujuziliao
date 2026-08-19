const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '99999mb' }));
app.use(express.urlencoded({ extended: true, limit: '99999mb' }));

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

app.use('/uploads', express.static(uploadDir));

const distDir = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
}

(async function main() {
  if (typeof db.ready === 'function') {
    try {
      await db.ready();
    } catch (e) {
      console.error('数据库初始化失败:', e.message);
      process.exit(1);
    }
  }

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/users', require('./routes/users'));
  app.use('/api/files', require('./routes/files'));
  app.use('/api/ledger', require('./routes/ledger'));
  app.use('/api/logs', require('./routes/logs'));
  app.use('/api/api-keys', require('./routes/apiKeys').router);

  if (fs.existsSync(distDir)) {
    app.get('*', (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`\n========================================`);
    console.log(`  数据资料管理系统已启动`);
    console.log(`  后端服务: http://localhost:${PORT}`);
    console.log(`  默认账号: admin / admin123`);
    console.log(`========================================\n`);
  });
})();
