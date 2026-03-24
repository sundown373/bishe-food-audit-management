# 连锁餐饮业匿名众测平台 - 后端 API

> 文档用途：后端启动、运行与部署说明（当前版本以 Linux 生产部署为准）。  
> 阅读顺序：项目结构 -> 本地开发 -> Linux 部署（Nginx + Gunicorn）。  
> 维护说明：路由、配置项、部署方式变化后请同步更新本文件。

## 项目结构（当前）

```text
back/
├── app/
│   ├── __init__.py              # 应用工厂（create_app）
│   ├── models.py                # 数据模型（SQLAlchemy）
│   ├── routes/                  # 路由层（用户/任务/店铺/反馈/申诉/统计...）
│   └── services/
│       ├── ai_client.py         # 阿里云百炼 AI 调用
│       └── cos_client.py        # 腾讯云 COS 上传封装
├── config.py                    # 配置分层（development/production）
├── run.py                       # 开发环境启动入口
├── requirements.txt             # Python 依赖
├── .env.example                 # 环境变量模板
└── README.md
```

## 一、开发环境启动（本地）

### 1) 创建虚拟环境并安装依赖

```bash
python -m venv venv
# Windows
.\venv\Scripts\Activate.ps1
# Linux/macOS
source venv/bin/activate

pip install -r requirements.txt
```

### 2) 配置环境变量

复制 `.env.example` 为 `.env`，按实际环境填写：

```bash
cp .env.example .env
```

### 3) 初始化数据库

```sql
CREATE DATABASE food_rating CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
mysql -u root -p food_rating < ../database/database.sql
```

### 4) 启动（仅开发）

```bash
python run.py
```

开发环境默认监听 `http://127.0.0.1:5000`。

---

## 二、生产部署（Linux：Nginx + Gunicorn）

> 生产环境不使用 `python run.py` 直出服务。

### 1) 服务器准备

- 系统：Ubuntu/CentOS 均可
- 安装：Python 3、pip、Nginx、MySQL（或远程 MySQL）
- 上传代码到服务器（建议 Git 拉取）

### 2) 安装依赖与配置

```bash
cd /srv/mystery-customer/back
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

填写 `.env`（数据库、微信、COS、AI 等配置）。

### 3) Gunicorn 启动

```bash
source venv/bin/activate
gunicorn -w 4 -b 127.0.0.1:5000 "app:create_app('production')"
```

说明：
- `-w 4` 为 worker 数，可按 CPU 调整
- 绑定内网 `127.0.0.1:5000`，由 Nginx 对外暴露 80/443

### 4) Nginx 反向代理

示例（`/etc/nginx/conf.d/mystery.conf`）：

```nginx
server {
    listen 80;
    server_name your-api-domain.com;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

检查并重载：

```bash
nginx -t
systemctl reload nginx
```

### 5) HTTPS（建议）

- 为 `server_name` 配置证书
- 小程序正式环境接口域名需使用 HTTPS 并配置到合法域名白名单

---

## 三、运行建议

- 敏感配置仅放 `.env`，不要提交仓库
- 生产建议配合 `systemd/supervisor` 托管 Gunicorn 进程
- 日志建议区分访问日志、应用日志、错误日志
- 发布前至少进行一次接口冒烟验证（登录/任务/提交/统计）

