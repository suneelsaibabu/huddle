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
| 5 | **AWS Lightsail server** `huddle-server` (Ohio, us-east-2) | Runs Huddle's server: Node.js, 2 GB memory, 2 CPUs, 60 GB disk, 3 TB data a month | Lightsail console → Instances → huddle-server | $12 a month (new-account credits may cover the first months) | Monthly | 2026-12-29 | Lightsail → huddle-server → Delete. Charges stop that hour. Delete its snapshots and static IP too |
| 6 | **Lightsail static IP** `huddle-ip` = 13.184.224.140 | The server's fixed address, so api.huddlechat.org always finds it | Lightsail → Networking | Free while attached to a server; about $3.60 a month if left unattached | Monthly | 2026-12-29 | Lightsail → Networking → huddle-ip → Delete (after deleting the server) |
| 7 | **Lightsail daily snapshots** of huddle-server (00:00 UTC) | Nightly backup copy of the whole server | Lightsail → huddle-server → Snapshots | About $0.05 per GB a month, only for changed data: roughly $1–3 a month | Monthly | 2026-12-29 | huddle-server → Snapshots → turn off automatic snapshots, then delete old ones |
| 8 | **DNS record** `api.huddlechat.org` → 13.184.224.140 (Cloudflare, DNS only for now) | The address the app uses to reach the server | Cloudflare → huddlechat.org → DNS → Records | Free | — | 2026-12-29 | Delete the record |
| 9 | **Twilio** (paid, upgraded 2026-12-31, Individual; account login support@huddlechat.org) | Texts the 6-digit sign-in code (Twilio Verify) | console.twilio.com | Pay as you go: $20 loaded 2026-12-31. About $0.05 a US code, $0.05–0.08 an India code. Geo permissions on (2026-12-31): US, Canada, India, UK, Ireland, Germany, France, Italy, Spain, Netherlands, Australia, UAE, Singapore — tick more countries in Messaging → Settings → Geo permissions as users arrive | **Watch the balance: top up or turn on auto-recharge before it runs out, or sign-in codes stop.** Raise the amount as users grow | 2026-12-29 | Remove the 3 TWILIO_ lines from /opt/huddle/server/.env, then Twilio Console → Account → Close account |
| 10 | **OpenAI** (API key `huddle-aws`, audio only) | Clear voice-to-text for the AI mic | platform.openai.com | About $0.006 a minute of speech. Key hard limit $10 a month while testing (raise before launch) | Prepaid credit, no subscription | 2026-12-29 | Remove OPENAI_API_KEY from /opt/huddle/server/.env (voice falls back to the iPhone's), then OpenAI → API keys → delete huddle-aws |
| 11 | **ffmpeg** on the Lightsail server (free, open source) | Reads 3 frames from each CineChat video so AI can check it | apt package on the server | Free. Each check costs about $0.003 of Claude | Nothing to pay | 2026-12-29 | `sudo apt remove ffmpeg` (videos then can't be checked, so they aren't sent) |
| 12 | **LiveKit Cloud** (project Huddle, free Build plan) | Sound and video for friend calls (from 2026-12-31), CineChat Live, Live Connect calls and dating video. A 10-minute call between two people uses 20 participant minutes; a 10-minute group call with 8 people uses 80 (from 2027-01-01) | cloud.livekit.io | Free: 5,000 participant minutes a month. After that a paid plan, about $0.0005 a person a minute. Plan: run LiveKit on our own server before launch (docs/LATER.md) | No card added | 2026-12-30 | Remove the 3 LIVEKIT_ lines from /opt/huddle/server/.env and restart (video turns off), then delete the project in LiveKit → Settings |
| 13 | **Resend** (email) | Emails the owner when LiveKit's free minutes reach 70%, 90% and 100% | resend.com | Free: 3,000 emails a month, 100 a day | No card | — | Remove RESEND_API_KEY from /opt/huddle/server/.env and restart; delete the account in Resend → Settings |
| 15 | **Apple Music API** (MusicKit key Huddle MusicKit) | Songs on Status: search, top songs and 30-second previews | The owner's Apple Developer account | $0 (part of the developer membership) | With the membership | 2026-12-30. Each search is shared by a country for a day. Apple asks previews to promote songs, not as background music: HUDDLE_MUSIC_ON_POSTS=0 turns songs off photos and videos | developer.apple.com → Keys → revoke Huddle MusicKit, then remove the APPLE_MUSIC_ lines from the server's .env |
| 16 | **Expo push service** + Apple push key (APNs) | Notifications: friend and group messages, calls ringing, friend requests, business chats | Expo account suneel05; the Apple push key is made by EAS when you sign in to Apple during a build | Free | Nothing to renew | 2026-12-30 | Delete `server/data/push.json` and restart the server (no more alerts), or revoke the key at developer.apple.com → Keys |
| 14 | **GIPHY** (API, beta key) | GIF search in chats | The owner's GIPHY developer account | $0 | No renewal | 2026-12-30. Beta key: 100 searches an hour. Ask for a free production key before launch | developers.giphy.com → Dashboard → delete the Huddle key, then remove GIPHY_API_KEY from the server's .env |

**Firebase for Android notifications (2026-12-31):** free Firebase project “Huddle” (huddle-2e560, Spark plan, Google Analytics off) in the Huddle Google account. Only Cloud Messaging is used, so Android phones get Huddle's notifications through Expo's push service. Free. To stop: Expo → huddle → Credentials → Android → remove the FCM V1 key, or delete the project in the Firebase console.

**Apple push key for calls (2026-12-31):** the “Huddle calls” APNs key (Key ID 3JPC94MWL2) under the Apple Developer Program, so friend calls ring like phone calls. No extra cost. To stop: developer.apple.com → Keys → Huddle calls → Revoke, and remove the APNS_ lines from the server's .env.

**Website online (2026-12-31):** DNS records `huddlechat.org` and `www.huddlechat.org` → 13.184.224.140 (Cloudflare, DNS only). Caddy on the server serves the `site/` folder at https://huddlechat.org (home, /privacy, /terms, /support); www redirects there. Free. To stop: delete the two DNS records and the site blocks in /etc/caddy/Caddyfile.

## Not switched on yet (added here when we do)

| Service | What for | Expected cost |
|---|---|---|
| Sentry | Crash and error reports | Free plan |
| LiveKit Cloud | Audio and video calls, lives | Free to start |
| RevenueCat | Apple in-app purchases | Free to start |
| Google Play (only for Android) | Android app | $25 once |

The keys each service needs are listed in `KEYS.md`.

**LiveKit minutes:** the server counts video minutes every minute and texts the owner at 70%, 90% and 100% of the 5,000 free minutes a month (needs a Twilio number in TWILIO_FROM). At 100% new CineChat lives wait until next month. This month's count is on the /review page.
