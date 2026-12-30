// The invite card: https://api.huddlechat.org/i/HU4K7Q2M. Chat apps show it as a Huddle card (title, line and picture).
// Tapped, it opens Huddle with the code filled in, or shows the code to copy with the App Store and Google Play buttons.
import { readFileSync } from 'node:fs';

const card = readFileSync(new URL('./public/invite-card.png', import.meta.url));
export const inviteCodePattern = /^HU[A-Z0-9]{6}$/;

/** Store links, once Huddle is published: HUDDLE_APP_STORE_URL and HUDDLE_PLAY_STORE_URL. Until then, "Coming soon". */
export function invitePage(code, { appStore, playStore, testFlight } = {}) {
  // Links come from the server's .env, never from the visitor.
  const button = (label, link, isMain) => link
    ? `<a class="btn${isMain ? ' main' : ''}" href="${link}">${label}</a>`
    : `<span class="btn off">${label} · coming soon</span>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>You're invited to Huddle</title>
<meta property="og:title" content="You're invited to Huddle">
<meta property="og:description" content="Chat, plan and ask AI together. Invite code ${code}">
<meta property="og:image" content="https://api.huddlechat.org/i/card.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="https://api.huddlechat.org/i/${code}">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<style>
  body{margin:0;background:#000;color:#f5f5f7;font:16px -apple-system,system-ui,sans-serif;display:flex;justify-content:center}
  main{max-width:420px;width:100%;box-sizing:border-box;padding:48px 24px;display:flex;flex-direction:column;gap:14px;align-items:center;text-align:center}
  img{width:96px;height:96px;border-radius:22px;border:1px solid #3a3a3c} h1{font-size:26px;margin:8px 0 0} p{color:#aeaeb2;margin:0}
  .code{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:16px;padding:16px;width:100%;box-sizing:border-box}
  .code b{font-size:30px;letter-spacing:4px;display:block;margin-top:4px}
  .btn{display:block;width:100%;box-sizing:border-box;padding:14px;border-radius:14px;background:#1c1c1e;border:1px solid #2c2c2e;color:#f5f5f7;text-decoration:none;font-weight:600;font-size:16px;cursor:pointer}
  .btn.main{background:#f5f5f7;color:#000;border-color:#f5f5f7} .btn.off{color:#8e8e93} .soon{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:14px;padding:14px;width:100%;box-sizing:border-box;line-height:1.45} .soon b{color:#f5f5f7} small{color:#8e8e93;font-size:13px}
</style></head><body><main>
<img src="/i/card-icon.png" alt="Huddle">
<h1>You're invited to Huddle</h1>
<p>Chat with friends, plan together and ask AI.</p>
<div class="code"><small>Invite code</small><b id="code">${code}</b></div>
<button class="btn" id="copy" type="button">Copy code</button>
<a class="btn main" href="huddle://invite/${code}">Open Huddle</a>
${appStore || testFlight || playStore ? `${button('Get it on the App Store', appStore || testFlight)}\n${button('Get it on Google Play', playStore)}` : '<p class="soon"><b>Huddle is almost here.</b><br>It’s coming soon to the App Store and Google Play. Keep this code: it’s waiting for you.</p>'}
<small>After you install Huddle, open You → Invite friends and paste the code. When you make your first purchase, you and your friend both get Huddle credit.</small>
</main><script>
// No Huddle on this phone: straight to its store, once Huddle is there. Chat apps' preview readers don't run this,
// so the card still shows. The code is in the message too, to paste after installing.
(() => {
  const ua = navigator.userAgent;
  const store = /iPhone|iPad|iPod/.test(ua) ? ${JSON.stringify(appStore || testFlight || '')} : /Android/.test(ua) ? ${JSON.stringify(playStore || '')} : '';
  if (store) location.replace(store);
})();
document.getElementById('copy').onclick = async () => {
  try { await navigator.clipboard.writeText('${code}'); document.getElementById('copy').textContent = 'Copied'; } catch { document.getElementById('copy').textContent = 'Hold the code to copy it'; }
};
</script></body></html>`;
}

// Apple's universal links: invite links open Huddle when it's installed. Team ID and bundle ID of the App Store app.
export const appleAppSite = { applinks: { details: [{ appIDs: ['QP5Q98DBQX.org.huddlechat.app'], components: [{ '/': '/i/*' }] }] } };

/** Answers /i/<code>, /i/card.png and /i/card-icon.png, and Apple's link file. Returns false for anything else. */
export function inviteRoute(url, res, stores) {
  if (url.pathname === '/.well-known/apple-app-site-association') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' });
    res.end(JSON.stringify(appleAppSite));
    return true;
  }
  if (url.pathname === '/i/card.png' || url.pathname === '/i/card-icon.png') {
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' });
    res.end(url.pathname === '/i/card.png' ? card : icon);
    return true;
  }
  const code = /^\/i\/([A-Za-z0-9]{8})$/.exec(url.pathname)?.[1]?.toUpperCase();
  if (!code || !inviteCodePattern.test(code)) return false;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(invitePage(code, stores));
  return true;
}

const icon = readFileSync(new URL('./public/invite-icon.png', import.meta.url));
