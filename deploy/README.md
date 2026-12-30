# Huddle server on AWS Lightsail

- Server: `huddle-server`, Ohio (us-east-2), Debian 12, Node 26. Fixed IP 13.184.224.140, https://api.huddlechat.org
- Login: `ssh -i ~/.ssh/huddle-lightsail.pem admin@13.184.224.140` (the key stays on the owner's Mac, never in git)
- Code lives in `/opt/huddle` (server/ and src/core/). Data in `/opt/huddle/server/data`. Settings in `/opt/huddle/server/.env` (mode 600, keys added by the owner only).
- Runs as the systemd service `huddle`; Caddy (`/etc/caddy/Caddyfile`) gives HTTPS and passes traffic to 127.0.0.1:8787.
- The Lightsail sample app, MariaDB and Redis are switched off. No PHP is installed.
- Security updates install on their own every day (unattended-upgrades). If `/var/run/reboot-required` exists, run `sudo systemctl reboot` (about a minute offline).

## Update the server with new code
From the project folder on the Mac:

    rsync -az --delete -e "ssh -i ~/.ssh/huddle-lightsail.pem" --exclude data --exclude .env --exclude '*.test.mjs' server/ admin@13.184.224.140:/opt/huddle/server/
    rsync -az --delete -e "ssh -i ~/.ssh/huddle-lightsail.pem" src/core/ admin@13.184.224.140:/opt/huddle/src/core/
    ssh -i ~/.ssh/huddle-lightsail.pem admin@13.184.224.140 "sudo systemctl restart huddle"

## Look at it
- Logs: `sudo journalctl -u huddle -n 50`
- Status: `systemctl status huddle caddy`

`setup.sh` and `finish.sh` are what first set the server up.
