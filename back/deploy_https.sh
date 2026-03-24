#!/usr/bin/env bash
set -euo pipefail

DOMAIN_API="api.foodinspectbishe.online"
DOMAIN_ROOT="foodinspectbishe.online"
DOMAIN_WWW="www.foodinspectbishe.online"

sudo apt update
sudo apt install -y certbot python3-certbot-nginx

sudo certbot --nginx \
  -d ${DOMAIN_API} \
  -d ${DOMAIN_ROOT} \
  -d ${DOMAIN_WWW} \
  --agree-tos \
  --register-unsafely-without-email \
  --redirect \
  -n

sudo certbot renew --dry-run
echo "HTTPS 配置完成"
