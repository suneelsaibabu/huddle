# Services Huddle uses: what's on, what it costs, how to stop it

Every outside account or paid service we switch on goes in this list, with how to turn it off. Keys and passwords
never go here; they stay in `server/.env` and your password manager.

**To shut everything down:** go down the "How to stop it" column from the bottom row to the top. Turn off
auto-renew on anything yearly so it doesn't charge again.

| # | Service | What it's for | Account | Cost | Renews | Started | How to stop it |
|---|---|---|---|---|---|---|---|
| 1 | **Apple Developer Program** | Putting Huddle on the App Store, TestFlight, push alerts | Your Apple ID (Individual) | $99 a year | Yearly, automatically | 2026-12-29, approved. Renews Dec 29, 2027. Team ID QP5Q98DBQX | developer.apple.com/account → Membership → turn off auto-renew. Or iPhone Settings → your name → Subscriptions → Apple Developer → Cancel. The app leaves the App Store when membership ends |
| 2 | **Web address `huddlechat.org`** (Cloudflare Registrar) | The server's address (`api.huddlechat.org`), owner dashboard, privacy, terms and support pages, invite links | Cloudflare account (not the Apple email) | $8.50 the first year, then $11.20 a year | Yearly, auto-renew **on**, next on Dec 29, 2027 | 2026-12-29 | dash.cloudflare.com → Domains → Registrations → huddlechat.org → turn off **Auto-renew**. The address stays yours until it expires. Turn it off only if you're closing Huddle: when the address lapses, the app stops working |
| 3 | **Email forwarding** (Cloudflare Email Routing) | `support@huddlechat.org` arrives in your Gmail | Same Cloudflare account | Free | Nothing to renew | 2026-12-29 | dash.cloudflare.com → huddlechat.org → Email → Email Routing → Routing rules → switch off `support@` (or Settings → Disable, which removes its email records) |
| 4 | **AWS** (account "Huddle", ID 627578976441) | Will run Huddle's server (Lightsail), backups (S3) and logs | Root login: support@huddlechat.org at console.aws.amazon.com → "Sign in using root user email" | Paid plan, pay as you go after up to $200 in credits. Budget alert "Huddle monthly spend": $25 a month (emails at 85%, 100% and forecast) | Monthly bill, nothing yearly | 2026-12-29 | Delete the Lightsail server and S3 buckets first, then console → account menu → Account → Close account. Stops all charges after the last bill |

## Not switched on yet (added here when we do)

| Service | What for | Expected cost |
|---|---|---|
| Sentry | Crash and error reports | Free plan |
| Twilio Verify | Texted sign-in codes | About $0.05 a code |
| LiveKit Cloud | Audio and video calls, lives | Free to start |
| RevenueCat | Apple in-app purchases | Free to start |
| Google Play (only for Android) | Android app | $25 once |

The keys each service needs are listed in `KEYS.md`.
