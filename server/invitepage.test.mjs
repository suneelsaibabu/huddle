import test from 'node:test';
import assert from 'node:assert/strict';
import { invitePage, inviteRoute } from './invitePage.mjs';
import { inviteCodeIn, inviteMessage } from '../src/core/referral.ts';

test('the invite card: a page for a real-looking code, with the code, the app link and store buttons', () => {
  const html = invitePage('HU4K7Q2M', {});
  assert.match(html, /og:image" content="https:\/\/api\.huddlechat\.org\/i\/card\.png/);
  assert.match(html, /huddle:\/\/invite\/HU4K7Q2M/);
  assert.match(html, /coming soon to the App Store and Google Play/);
  assert.match(invitePage('HU4K7Q2M', { appStore: 'https://apps.apple.com/app/huddle' }), /href="https:\/\/apps\.apple\.com\/app\/huddle"/);
  const res = { writeHead() {}, end() {} };
  assert.equal(inviteRoute(new URL('https://x/i/hu4k7q2m'), res, {}), true);
  assert.equal(inviteRoute(new URL('https://x/i/XX123456'), res, {}), false);
});

test('the share message carries the link, and the app reads the code from either link', () => {
  assert.match(inviteMessage('HU4K7Q2M', '$3.00'), /https:\/\/api\.huddlechat\.org\/i\/HU4K7Q2M$/);
  assert.equal(inviteCodeIn('huddle://invite/HU4K7Q2M'), 'HU4K7Q2M');
  assert.equal(inviteCodeIn('https://api.huddlechat.org/i/hu4k7q2m'), 'HU4K7Q2M');
  assert.equal(inviteCodeIn('https://example.com/i/HU4K7Q2M'), undefined);
  assert.equal(inviteCodeIn(undefined), undefined);
});

test('contact and friend invites carry the Huddle card link', async () => {
  const { smsInvite, friendInvite } = await import('../src/core/friends.ts');
  assert.match(smsInvite({ username: 'a', link: 'K7Q2' }, 'https://api.huddlechat.org/i/HU4K7Q2M'), /invite code K7Q2\)\.\nhttps:\/\/api\.huddlechat\.org\/i\/HU4K7Q2M$/);
  assert.match(friendInvite({ username: 'a', link: 'K7Q2' }, 'https://huddlechat.org'), /\nhttps:\/\/huddlechat\.org$/);
});

test('with store links set, phones go straight to their store; without, the page stays', () => {
  const html = invitePage('HU4K7Q2M', { appStore: 'https://apps.apple.com/app/id1', playStore: 'https://play.google.com/store/apps/details?id=x' });
  assert.match(html, /iPhone\|iPad\|iPod\/\.test\(ua\) \? "https:\/\/apps\.apple\.com\/app\/id1"/);
  assert.match(html, /Android\/\.test\(ua\) \? "https:\/\/play\.google\.com/);
  assert.match(invitePage('HU4K7Q2M', {}), /\? "" : \/Android\/\.test\(ua\) \? ""/);
});

test("Apple's link file names Huddle's App Store app and only invite links", async () => {
  const { appleAppSite } = await import('./invitePage.mjs');
  assert.deepEqual(appleAppSite.applinks.details[0], { appIDs: ['QP5Q98DBQX.org.huddlechat.app'], components: [{ '/': '/i/*' }] });
});
