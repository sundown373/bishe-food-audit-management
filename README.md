# 连锁餐饮业匿名众测平台

基于微信小程序 + Flask + MySQL 的餐饮暗访任务管理平台。  
系统覆盖总部、店长、匿名众测员、第三方质检四类角色，支持任务发布、接单、提交、审核、整改、申诉、核销的完整业务闭环。

## 项目是做什么的

- 总部可管理店铺、发布暗访任务、审核任务提交、查看统计数据。
- 匿名众测员可接单并提交图文/视频材料与问卷评分。
- 店长可查看整改要求、提交整改内容并发起申诉。
- 第三方质检可对申诉进行裁决。
- 平台集成腾讯云 COS（媒体存储）与阿里云百炼 AI（多模态分析）。

## 技术栈

### 后端
- Python 3
- Flask、Flask-SQLAlchemy、Flask-CORS
- MySQL（PyMySQL）
- requests（外部接口调用）
- python-dotenv（环境变量管理）
- Gunicorn（生产部署）

### 前端
- 微信小程序原生开发（JavaScript / WXML / WXSS）
- ECharts（数据可视化）

### 云与外部服务
- 腾讯云 COS（图片/视频上传与访问）
- 阿里云百炼（DashScope 兼容接口，多模态 AI 分析）
- Nginx + HTTPS（生产反向代理）

## 项目目录说明

```text
.
├── back/       # Flask 后端服务与 API
├── forward/    # 微信小程序前端工程
└── database/   # 数据库脚本与数据库设计说明
```

### `back/`（后端）
- 应用工厂：`back/app/__init__.py`
- 数据模型：`back/app/models.py`
- 路由模块：`back/app/routes/`
- 服务封装：`back/app/services/`（AI、COS 等）
- 启动入口：`back/run.py`
- 配置文件：`back/config.py`、`back/.env`

### `forward/`（小程序）
- 小程序页面：`forward/pages/`
- 全局配置：`forward/app.json`、`forward/app.js`
- 小程序项目配置：`forward/project.config.json`

### `database/`（数据库）
- 建表脚本：`database/database.sql`
- 设计文档：`database/README.md`

## 本地快速启动

### 1) 准备数据库

先创建数据库：

```sql
CREATE DATABASE food_rating CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

再导入建表脚本（在项目根目录执行）：

```bash
mysql -u root -p food_rating < database/database.sql
```

### 2) 启动后端（Flask）

```bash
cd back
python -m venv venv
```

Windows:

```bash
.\venv\Scripts\Activate.ps1
```

Linux/macOS:

```bash
source venv/bin/activate
```

安装依赖并启动：

```bash
pip install -r requirements.txt
python run.py
```

默认地址：`http://127.0.0.1:5000`

> 说明：请先在 `back/.env` 中配置 `DATABASE_URL`、`SECRET_KEY`、`AI`、`COS`、`WECHAT` 等环境变量。

### 3) 启动前端（微信小程序）

1. 打开微信开发者工具。  
2. 导入项目目录 `forward/`。  
3. 在开发者工具中编译运行。  
4. 确认 `forward/app.js` 的 `baseUrl` 指向本地后端或你的部署地址。

## 生产部署（概览）

- 后端使用 Gunicorn 托管（不直接使用开发服务器）。
- 通过 Nginx 反向代理对外提供 80/443 服务。
- 使用 HTTPS 域名，并在微信小程序后台配置合法请求域名。

详细步骤见：`back/README.md`

## 参考文档

- 后端说明：`back/README.md`
- 数据库说明：`database/README.md`
