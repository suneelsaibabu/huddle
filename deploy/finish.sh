set -e
cd /opt/huddle
npm install --omit=dev --no-audit --no-fund --silent
if [ ! -f server/.env ]; then cp /tmp/env.start server/.env; fi
chmod 600 server/.env
mkdir -p server/data
sudo cp /tmp/huddle.service /etc/systemd/system/huddle.service
sudo cp /tmp/Caddyfile /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl enable --now huddle
sudo systemctl restart huddle caddy
sleep 4
systemctl is-active huddle caddy
curl -s -o /dev/null -w "local %{http_code}\n" http://127.0.0.1:8787/talk/rooms
