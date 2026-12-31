# Keys Huddle needs

The list of outside services the app uses, and the key each one needs. Suneel creates every key himself, near the end,
and puts them in `server/.env` (never in the app, never in git). `server/.env.example` has the same names.
Without a key, that part of the app shows its "not set up" state or test data clearly marked as such.

Status: ✅ in `server/.env` · ⬜ not yet

## In use now

| Key in `server/.env` | What it's for in Huddle | Where to get it | Status |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | All Huddle AI | platform.claude.com → API keys. Set a monthly limit | ✅ |
| `GOOGLE_PLACES_KEY` | Real places, restaurants, "near me" | Google Cloud → key limited to Places API (New) | ✅ |
| `TICKETMASTER_KEY` | Real concerts, games, shows | developer.ticketmaster.com ("Consumer Key"), free | ⬜ |
| `OPENAI_API_KEY` | Clear voice-to-text for the AI mic (full builds too; the phone's own is the fallback) | platform.openai.com → API keys. Restricted: Audio only. Monthly hard limit set on the key | ✅ on the live server 2026-12-29 (key `huddle-aws`) |
| `TMDB_API_KEY` | Movie facts and director photos in CineChat Spotlight | themoviedb.org → Settings → API, free (credit TMDB) | ⬜ |
| `GIPHY_API_KEY` | GIF search in chats | developers.giphy.com | ✅ beta key (100 searches an hour) |
| `APPLE_MUSIC_KEY_ID`, `APPLE_TEAM_ID`, `APPLE_MUSIC_KEY_FILE` | Songs on Status: search and 30-second previews | developer.apple.com → Keys → Media Services (Media ID media.org.huddlechat.app) | ✅ key Huddle MusicKit, on the live server (data/musickit.p8) |
| `HUDDLE_MUSIC_ON_POSTS` | `0` keeps songs off photos, videos and words | — | Optional, default 1 |
| `GOOGLE_SEARCH_KEY` + `GOOGLE_SEARCH_ID` | Web search answers for AI | Google Cloud (Custom Search API) + programmablesearchengine.google.com | ⬜ |
| `LIVEKIT_URL` + `LIVEKIT_API_KEY` + `LIVEKIT_API_SECRET` | Live video: lives, Live Connect calls, dating video | cloud.livekit.io → project Huddle → Settings → API keys (the secret shows only once, when a key is made) | ✅ on the live server 2026-12-30 (key `huddle-server`); add with the `livekitkeys` helper or nano |
| `APNS_KEY_ID` + `APNS_TEAM_ID` + `APNS_KEY_FILE` + `APNS_TOPIC` | Friend calls ring like phone calls on iPhone (CallKit), even when Huddle is closed or locked | developer.apple.com → Keys → “Huddle calls” (APNs, Sandbox & Production). The .p8 downloads only once: a copy is in `~/.huddle-keys/` on the Mac | ✅ on the live server 2026-12-31 (Key ID 3JPC94MWL2, file in /opt/huddle/keys) |
| Firebase FCM V1 key (no env var) | Android notifications for messages, calls and friend requests, sent through Expo's push service | console.firebase.google.com → project “Huddle” (huddle-2e560) → Project settings → Service accounts. Uploaded to Expo → huddle → Credentials → Android → FCM V1. A copy is in `~/.huddle-keys/firebase-fcm.json`; `google-services.json` (not secret) is in the repo | ✅ 2026-12-31 |
| `RESEND_API_KEY` + `HUDDLE_OWNER_EMAIL` | Owner alerts by email: LiveKit free minutes at 70%, 90% and 100% | resend.com → API Keys (free plan). The owner email must be the Resend account's own email until a domain is added | ⬜ |
| `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_VERIFY_SID` | Texts the sign-in code, so each number is really the person's (needed before contacts can find people) | twilio.com → Console (Account SID, Auth Token) → Verify → Services → create one (its SID starts with VA). About $0.05 a code | ✅ on the live server (trial) 2026-12-29 |
| `EVERY_ORG_KEY` | Charity lives: search real US charities | staging.every.org/developer for testing, every.org/developer for real. Public API key | ⬜ |
| `EVERY_ORG_WEBHOOK_TOKEN` | Charity lives: Every.org tells Huddle about each gift | Same developer page → Partner webhook. Use the webhook address shown on Huddle's review page | ⬜ |
| `HUDDLE_STATS_PASSWORD` | Opens the owner dashboard (`/stats`) on your phone | A password you make up, 12 letters or more (a setting, not a key) | ⬜ |
| `HUDDLE_TEST_DATA` | `1` on your Mac only: pretend businesses, sign-in codes shown on screen, made-up charities; needed for `HUDDLE_TEST_PURCHASES` and `HUDDLE_AUTO_APPROVE` to work. Leave it out (or `0`) on the AWS server | (a setting, not a key) | ✅ Mac |
| `HUDDLE_OWNER_PHONES` | The owner's own numbers, like `+15550001111`. Once checked with a texted code, no answer, search or voice limits and their own daily dollar cap, apart from everyone else's | (a setting, not a key) | ✅ live server |
| `HUDDLE_TESTER_PHONES` | Testers' numbers, like `+15550002222`: no answer, search or voice limits, no owner alerts | (a setting, not a key) | add on live server |
| `HUDDLE_TEAM_DAILY_USD` | The most owner and tester AI may cost a day, apart from `HUDDLE_AI_DAILY_USD`. Default: the same amount | (a setting, not a key) | optional |
| `EVERY_ORG_STAGING` | `1` while testing with fake cards on staging.every.org, `0` for real money | (a setting, not a key) | ⬜ |

## Needed before release (not built yet)

| Service | What for | Notes |
|---|---|---|
| Apple Developer account | App Store, own app build (video works there), push alerts | $99 a year, developer.apple.com |
| In-app purchases (Apple, maybe through RevenueCat) | Coins, Live Connect Plus | Replaces `HUDDLE_TEST_PURCHASES` |
| ID check (e.g. Persona or Stripe Identity) | Blue tick and Live Connect providers, 18+ | Replaces the manual review |
| Payouts (e.g. Stripe Connect) | Paying hosts for gifts | Needs a lawyer first |
| Charity partner outside the US | India (80G receipts, e.g. GiveIndia), UK (PayPal Giving Fund), others (GlobalGiving) | Partner agreement + lawyer |
| Photos for places/events (Unsplash or Pexels) | Pictures where Google has none | Free keys, credit the photographer |
| Hosting for the server | Running Huddle's server for everyone | Then `HUDDLE_BEHIND_PROXY=1` |
| Stripe (web checkout) | Businesses paying for ads on Status (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) | Apple may not allow ad payments through in-app purchase, so businesses pay on a web page. Until then only test purchases (`HUDDLE_TEST_PURCHASES=1`) |
