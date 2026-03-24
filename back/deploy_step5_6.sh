#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/home/ubuntu/keshe/back"
APP_USER="ubuntu"
SERVICE_NAME="keshe-backend"
DOMAIN_API="api.foodinspectbishe.online"
DOMAIN_ROOT="foodinspectbishe.online"
DOMAIN_WWW="www.foodinspectbishe.online"

echo "[1/5] 写入 systemd 服务..."
sudo tee /etc/systemd/system/${SERVICE_NAME}.service > /dev/null <<EOT
[Unit]
Description=Keshe Flask Backend
After=network.target

[Service]
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=${APP_DIR}/.env
ExecStart=${APP_DIR}/venv/bin/gunicorn -w 4 -k gthread --threads 4 -b 127.0.0.1:5000 run:app
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOT

echo "[2/5] 启动并设置开机自启..."
sudo systemctl daemon-reload
sudo systemctl enable ${SERVICE_NAME}
sudo systemctl restart ${SERVICE_NAME}
sudo systemctl --no-pager status ${SERVICE_NAME} || true

echo "[3/5] 安装并配置 Nginx..."
sudo apt update
sudo apt install -y nginx

sudo tee /etc/nginx/sites-available/${SERVICE_NAME} > /dev/null <<EOT
server {
    listen 80;
    server_name ${DOMAIN_API} ${DOMAIN_ROOT} ${DOMAIN_WWW};

    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOT

if [ ! -L /etc/nginx/sites-enabled/${SERVICE_NAME} ]; then
  sudo ln -s /etc/nginx/sites-available/${SERVICE_NAME} /etc/nginx/sites-enabled/${SERVICE_NAME}
fi

if [ -L /etc/nginx/sites-enabled/default ]; then
  sudo rm -f /etc/nginx/sites-enabled/default
fi

echo "[4/5] 检查并重载 Nginx..."
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl restart nginx

echo "[5/5] 完成。当前可先用 HTTP 验证："
echo "    http://${DOMAIN_API}"
echo "    systemd日志: sudo journalctl -u ${SERVICE_NAME} -f"
echo "    nginx日志:  sudo tail -f /var/log/nginx/error.log"
