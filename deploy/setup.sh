set -e
sudo systemctl disable --now pm2-nodeapp mariadb redis-server 2>/dev/null || true
sudo DEBIAN_FRONTEND=noninteractive apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq caddy rsync >/dev/null
sudo mkdir -p /opt/huddle && sudo chown admin:admin /opt/huddle
echo setup-ok
