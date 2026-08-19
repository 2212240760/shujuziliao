# 数据资料管理台账系统

一个基于 **Vue 3 + Node.js + SQLite** 的全栈数据、资料、文件管理台账系统，适用于中小企业的内部资料管理和各类台账记录。

## ✨ 功能特点

### 📁 文件资料管理
- 文件分类管理（支持增删改查、排序）
- 多文件批量上传（支持100MB以内文件）
- 文件关键词检索（文件名/描述/标签）
- 文件下载、编辑信息、删除
- 上传者、下载次数统计

### 📒 台账记录管理
- 自定义台账模板（支持多种字段类型）
  - 文本、数字、日期、下拉选择、多行文本
  - 字段是否必填、选项配置
- 内置 3 个默认模板：办公用品台账、固定资产台账、合同管理台账
- 台账记录增删改查
- 按内容关键词搜索
- **一键导出 Excel**

### 👥 用户权限管理
- 用户增删改查
- 管理员 / 普通用户 角色区分
- 密码加密存储（bcrypt）
- JWT Token 认证机制
- 个人中心修改密码

### 📊 其他功能
- 首页数据概览（统计卡片、快捷操作、最近操作）
- 操作日志记录（管理员可查看）
- 响应式布局，支持侧边栏折叠

## 🚀 快速开始

### 环境要求
- **Node.js** >= 16.0.0
- **npm** >= 8.0.0

### 安装与启动

#### 方式一：使用启动脚本（Windows 推荐）

1. **双击运行 `install.bat`** - 首次使用，安装所有依赖
2. **双击运行 `start.bat`** - 启动系统，会自动打开浏览器

#### 方式二：命令行启动

```bash
# 1. 安装后端依赖
npm install

# 2. 安装前端依赖
cd client
npm install
cd ..

# 3. 开发模式（前后端同时启动）
npm run dev

# 或分别启动
npm run server    # 后端：http://localhost:3000
npm run client    # 前端：http://localhost:5173
```

### 默认账号
```
用户名: admin
密码:   admin123
```

首次登录后请及时修改密码！

## 📦 生产部署

```bash
# 1. 构建前端
npm run build

# 2. 启动服务
npm start
# 访问: http://localhost:3000
```

## 📂 项目结构

```
.
├── install.bat              # 一键安装脚本
├── start.bat                # 一键启动脚本
├── package.json             # 后端配置
├── server/                  # 后端代码
│   ├── app.js               # 服务入口
│   ├── database/
│   │   └── db.js            # SQLite 数据库初始化
│   ├── middleware/
│   │   └── auth.js          # 认证中间件（JWT）
│   ├── routes/
│   │   ├── auth.js          # 登录/登出/密码
│   │   ├── users.js         # 用户管理
│   │   ├── files.js         # 文件管理
│   │   ├── ledger.js        # 台账管理
│   │   └── logs.js          # 操作日志
│   └── uploads/             # 上传文件存储目录
└── client/                  # 前端代码
    ├── package.json
    ├── vite.config.js
    ├── index.html
    └── src/
        ├── main.js          # 入口文件
        ├── App.vue
        ├── router/          # 路由配置
        ├── store/           # Pinia 状态管理
        ├── api/             # API 接口封装
        ├── utils/           # 工具函数（axios封装）
        ├── styles/          # 全局样式
        └── views/           # 页面组件
            ├── Login.vue    # 登录页
            ├── Layout.vue   # 主布局
            ├── Dashboard.vue # 首页
            ├── Files.vue    # 文件管理
            ├── Ledger.vue   # 台账管理
            ├── Users.vue    # 用户管理
            ├── Logs.vue     # 操作日志
            └── Profile.vue  # 个人中心
```

## 🛠️ 技术栈

### 后端
- **Express** - Web 框架
- **better-sqlite3** - SQLite 数据库驱动
- **JWT** - 身份认证
- **bcryptjs** - 密码加密
- **Multer** - 文件上传
- **xlsx** - Excel 导出

### 前端
- **Vue 3** - 前端框架
- **Pinia** - 状态管理
- **Vue Router** - 路由
- **Element Plus** - UI 组件库
- **Axios** - HTTP 请求
- **Vite** - 构建工具

## ⚙️ 配置说明

数据库文件位置：`server/database/data.db`
上传文件位置：`server/uploads/`

## 📝 注意事项

1. 首次启动会自动创建数据库和默认管理员账号
2. 删除分类前需确保分类下没有文件
3. 删除台账模板前需确保模板下没有记录
4. 至少保留一个管理员账号
5. 上传的文件最大支持 100MB

## 🔐 安全建议

- 生产环境修改 `server/middleware/auth.js` 中的 `JWT_SECRET`
- 定期备份 `server/database/data.db` 数据库文件
- 定期备份 `server/uploads/` 上传文件目录
