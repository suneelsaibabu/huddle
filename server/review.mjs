// The owner's review page for CineChat reports: http://localhost:8787/review, opened in a browser on the computer
// running the server. Only that computer can open it: phones on the Wi-Fi and the internet are turned away.
import { randomUUID } from 'node:crypto';

const isLoopback = (address) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '');
const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const when = (at) => (at ? new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

/** Answers /review and /review/decide, and says whether it did. */
export function makeReview({ talk, isBehindProxy }) {
  // A new secret each start, written into the page: another website open in the same browser can't read it, so it can't press the buttons.
  const secret = randomUUID();
  return async (req, res, url, { bodyOf, reply }) => {
    if (url.pathname !== '/review' && url.pathname !== '/review/decide') return false;
    // Asked for by the name localhost too, so a website can't reach it by pointing its own name at this computer.
    const isLocalName = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
    if (isBehindProxy || req.headers['x-forwarded-for'] || !isLoopback(req.socket.remoteAddress) || !isLocalName) { reply(res, 404, { error: 'Not found' }); return true; }
    if (url.pathname === '/review/decide') {
      if (req.method !== 'POST' || req.headers['x-review-secret'] !== secret) { reply(res, 403, { error: 'Not allowed' }); return true; }
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { id, decision } = body.json ?? {};
      reply(res, talk.decide(id, decision) ? 200 : 400, {});
      return true;
    }
    const cases = talk.cases();
    const label = { checking: 'AI is checking', blocked: 'Writer blocked', kept: 'Kept', waiting: 'Needs your decision', lifted: 'Block lifted' };
    const rows = cases.map((one) => `
      <article class="${one.status}">
        <header><b>${escape(one.name)}</b> in ${escape(one.where)} · ${escape(when(one.sentAt))}<span class="tag">${escape(label[one.status] ?? one.status)}</span></header>
        <p>${escape(one.text) || '<i>(a GIF or sticker)</i>'}</p>
        <footer>
          AI: <b>${escape(one.verdict ?? '…')}</b> · ${one.reports} report${one.reports === 1 ? '' : 's'} on this · ${one.reportsAgainst} people reported this writer · ${one.strikes} strike${one.strikes === 1 ? '' : 's'} in 90 days
          ${one.blockedUntil ? ` · blocked until ${escape(when(one.blockedUntil))}` : ''}${one.decidedBy ? ' · decided by you' : ''}
        </footer>
        <div class="buttons">
          <button data-id="${escape(one.id)}" data-decision="block">Block writer (${one.strikes ? '1 week' : '24 hours'})</button>
          <button data-id="${escape(one.id)}" data-decision="keep">Keep, it’s fine</button>
          ${one.blockedUntil ? `<button data-id="${escape(one.id)}" data-decision="lift">Lift block</button>` : ''}
        </div>
      </article>`).join('');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'", 'x-frame-options': 'DENY' });
    res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CineChat reports</title>
<style>
  body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#000;color:#f5f5f7;max-width:760px;margin:0 auto;padding:24px}
  h1{font-size:26px;margin:0 0 4px} .note{color:#8e8e93;margin:0 0 20px}
  article{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:16px;padding:14px 16px;margin:0 0 12px}
  article.waiting{border-color:#ff9f0a} article.blocked{border-color:#ff453a55} article.kept,article.lifted{opacity:.7}
  header{display:flex;gap:6px;align-items:center;flex-wrap:wrap;color:#aeaeb2} header b{color:#fff}
  .tag{margin-left:auto;font-size:12px;font-weight:700;padding:3px 9px;border-radius:10px;background:#2c2c2e}
  .waiting .tag{background:#ff9f0a33;color:#ffb340} .blocked .tag{background:#ff453a33;color:#ff6961}
  p{margin:8px 0;white-space:pre-wrap;word-break:break-word} footer{color:#8e8e93;font-size:13px}
  .buttons{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
  button{font:inherit;font-weight:600;border:0;border-radius:18px;padding:8px 14px;background:#2c2c2e;color:#fff;cursor:pointer}
  button[data-decision=block]{background:#f5f5f7;color:#000}
</style></head><body>
<h1>CineChat reports</h1>
<p class="note">AI checks each reported message. If it breaks the rules, it’s hidden and its writer can’t write in CineChat for 24 hours, or a week if it happens again within 90 days. When AI isn’t sure, you decide here. Only this computer can open this page. Everything resets when the server restarts.</p>
${rows || '<p class="note">No reports yet.</p>'}
<script>
  for (const button of document.querySelectorAll('button')) button.addEventListener('click', async () => {
    button.disabled = true;
    await fetch('/review/decide', { method: 'POST', headers: { 'content-type': 'application/json', 'x-review-secret': ${JSON.stringify(secret)} }, body: JSON.stringify({ id: button.dataset.id, decision: button.dataset.decision }) });
    location.reload();
  });
</script></body></html>`);
    return true;
  };
}
