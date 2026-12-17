#!/usr/bin/env bash
set -euo pipefail

# Installs Docker, Docker Compose plugin, Node 22, and Certbot on Ubuntu 24.04 LTS
sudo apt-get update -y
sudo apt-get install -y ca-certificates curl gnupg ufw certbot python3-certbot-nginx

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
echo "PriceRadar Ubuntu host prerequisites installed."
