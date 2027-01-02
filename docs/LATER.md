# What to set up later, and what it needs

Everything the app still depends on before real businesses and customers can use it. Keys and their names are in
`KEYS.md`; this file says what each piece is for and what has to happen first. Tick items off as they're done.

## Must have before release

| What | Why | What it needs |
|---|---|---|
| Apple Developer account | App Store, a real app build (not Expo Go), push alerts, video | $99 a year at developer.apple.com, in your name or your company's |
| A real app build (EAS Build) | Push alerts, video calls and lives, background work; Expo Go can't do these | The Apple account, then `npx eas-cli@latest build` |
| Server hosting | Today the server runs on this Mac through a temporary tunnel; it stops when the Mac sleeps | A host (Fly.io, Render, Railway or a VPS), a domain name, `HUDDLE_BEHIND_PROXY=1` |
| A real database | Pages, chats, teams and ads are kept in JSON files in `server/data`. Fine for testing, not for many users | Postgres or SQLite with backups, and a move of `server/data/*.json` into it |
| Sign-in accounts | Today a person is known by their phone. Reinstalling or a new phone loses their business, team place and chats | Sign in with Apple (required by Apple if other sign-ins exist), maybe phone number by SMS (Twilio) |
| Push notifications for staff | Built 2026-12-30 for the owner and customers. Staff (not the owner) don't get alerts yet: the server keeps only a code for each, not who they are | Keep each staff member's id with their team place |
| Privacy policy and terms | Apple requires them; businesses and staff need to know the rules | A lawyer, or a reviewed template, at a public web address |
| Delete `assets/live/red-carpet.jpg` | It isn't licensed | Remove it, or buy a licence |
| Music on Status | Songs come from Apple Music previews (built 2026-12-30), playing on photos, videos and words like Instagram. Apple's guideline 5.2.5 says previews shouldn't be used for entertainment, so App Review may object | Ask Apple Developer Support in writing before launch. If they say no: HUDDLE_MUSIC_ON_POSTS=0 (song statuses only), or licence music from labels (Feed.fm, T-Series, Saregama, Aditya Music) |

## Payments

| What | Why | What it needs |
|---|---|---|
| In-app purchases | Coins, Huddle Plus, Live Connect Plus | App Store Connect products; RevenueCat makes it easier |
| Stripe (web checkout) | Businesses paying for plans and Business cards; Apple may not allow these as in-app purchases | Stripe account, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, a payment web page |
| Payouts (Stripe Connect) | Paying hosts for gifts in lives | Stripe Connect, and a lawyer first |
| Charity partners | Charity lives (Every.org in the US; GiveIndia, PayPal Giving Fund, GlobalGiving elsewhere) | Partner agreements, keys in `KEYS.md` |

## Business features still to build

| What | Why | What it needs |
|---|---|---|
| Huddle AI answering for real businesses | Customers get answers at once from the business's own page, while staff are busy | Only the Anthropic key already in use. Needs a yes on the plan |
| Business check beyond a website | A blue tick for businesses with no website | A business ID check (Stripe Identity, Persona, or a government business registry) |
| Huddle for Business app, or a computer page | Desk teams answering many chats | A second app build, or a web page using the same server |
| Business card plans | Pick days and hours, free first day, price shown | Was proposed; needs a yes |
| Team stats for owners | Chats answered, first reply time | Small server addition |

## Keys still empty (see `KEYS.md`)

Ticketmaster (events), OpenAI (speech to text in Expo Go only), TMDB (movie facts), Giphy (GIFs), Google Custom Search
(web answers), LiveKit (video), Every.org (charity), Unsplash or Pexels (photos where Google has none).

## Before the first real business joins

1. Server hosted on a real address, with the database and backups.
2. Sign-in accounts, so nobody loses their business by changing phones.
3. Push alerts working in the real app build.
4. Privacy policy and terms published.
5. Send them `docs/FOR-BUSINESSES.md`.

## Paying for seats in Huddle
- Today customers ask for seats in the chat and pay the business directly.
- Later: a payment partner (such as Stripe Connect) so a theater, bus company or venue can take payment in the app when
  it confirms. Needs the business's own payout account, refunds per its rules, and a key in KEYS.md.

## Numbers and dashboards

- **Owner dashboard:** `http://localhost:8787/stats`, opened on the Mac running the server. It shows people per day, week and month, how many come back, features used, Live, businesses, promotions and money. It never opens through the tunnel. When the server moves to real hosting, it needs a real sign-in before it can be opened from anywhere else.
- **Downloads** come from App Store Connect and Google Play Console once Huddle is in the stores.
- **Money** shows test purchases for now. Once Apple, Google or Stripe payments are on, their own reports are the true totals. Live coins in currencies other than US dollars aren't added up yet.
- **Business numbers** for managers are only in the owner's Business account for now. Later, managers could see them in their Work screen too.

## Groups

- **@AI in group chats**, so a member can ask AI something everyone sees. Left out for now, because it costs AI spend.
- ~~Push notifications for new group messages~~ Built 2026-12-30.
- Group photos are kept as small pictures in the server's file. Real hosting should keep them in file storage instead.

## Friends

- Find friends from phone contacts (needs contacts permission and phone sign-in).
- ~~Push notifications for friend requests and friend messages~~ Built 2026-12-30.
- Friend counts on the owner dashboard (the server already counts usernames and friendships).

## Calls

- Sound and video in friend calls, through LiveKit (needs a Huddle test build; Expo Go can't do live audio).
- Ringing when Huddle is closed: iPhone's own call screen (CallKit + VoIP push) is built; each iPhone must open Huddle once to register. Android rings full screen with the phone's ringtone (2027-01-01).
- Group voice and video calls, up to 8 people, are built (2027-01-01). Later: add someone to a call that's on, a call link, and more than 8 people.
- Notifications still to add: a reply to your review, a followed star going live.
- Call links to share.
- Call counts on the owner dashboard (the server already counts today's calls, answered and missed).


## Database and cache, when users grow
- Today Huddle's server keeps data in JSON files in `/opt/huddle/server/data` on one Lightsail server, with nightly snapshots. Fine for the first few thousand users.
- Around 10,000 users, or when the server feels slow: move data to a managed database (Lightsail managed PostgreSQL, from about $15 a month, with its own backups).
- Add a cache (Redis) only when running 2+ servers behind a load balancer.
- The sample MariaDB and Redis that came with the Lightsail Node.js image are switched off (not deleted) on 2026-12-29; they were empty and unused.

## CineChat media in rooms (before turning it on)
- Photos, 30-second videos and voice notes work in **private chats only** (2026-12-29). Each is checked by AI first (Claude Haiku: a photo, or 3 frames from a clip read with ffmpeg on the server; a voice note's words), and kept 7 days in the server's memory.
- Before rooms (strangers) get media: switch on child-safety scanning (Cloudflare CSAM Scanning Tool, free, or Microsoft PhotoDNA) and report what it finds as US law requires. Then show room media blurred until tapped for people you don't follow.
- With many users: keep media in object storage (S3 or R2) instead of memory, so a restart doesn't lose it.

## CineChat Live
- Live Pro add-on (up to 500 watching): needs Apple purchases (RevenueCat). For now the owner's numbers count as Live Pro for testing.
- Run LiveKit ourselves (open source) on its own Lightsail server before many people use Live, so a live costs only data instead of per-minute fees. Check the data allowance of the server size picked, then point LIVEKIT_URL at it.
- Video plays only in Huddle's own build (TestFlight), not Expo Go.

## Group games (plan: "Huddle group games plan" doc)
- Done 2026-12-30: the Prediction game (group → Games). Needs the live server updated and a new phone build before people can play.
- Done 2026-12-31: Most likely (secret votes, totals only), Two truths and a lie, and Whose song? (group → Games, tabs at the top). All share the weekly points board and crown.
- Still to build: the weekly comic (needs an image API key, OpenAI or Google, and the opt-out notice) and "Who is this?" (waits for CSAM scanning).
- Build order was: Prediction game first, then the others in the doc. "Who is this?" (childhood photos) waits for child-safety (CSAM) scanning. Weekly comic: the admin turns it on, everyone gets a notice, and anyone can opt out.
- Every game result can go to Huddle Status with one tap: the weekly crown, a Prediction winner, the weekly comic.
- Once a game is built, post on Huddle's own Status how to play it, with screenshots showing where to tap.
- Show the games in Huddle's advertising and App Store page: "this is our future, play like this" (screenshots and the App Store preview video).
- Reminder for the owner: when all the games are built, send a new build to testing.

## Splits (built 2026-12-31)
- The short chat lines and notifications from Splits are in English for now ("🧾 Dinner · $60.00 · split 3 ways"). Translate them per reader, like other notifications.
- Payment links (UPI, Venmo, Zelle, PayPal) to pay from Settle up: only links that open the person's own app, Huddle never holds or moves money.
- Currency conversion between chats in different currencies. Today the You → Splits total shows only when all chats use one currency.
- A date picker for older bills (today and yesterday are buttons; AI fills any day that's said).

## Live Reels
- Auto-translated captions on lives, so a Telugu live can be followed in Hindi or English.
- Interest is learned only on each phone (watch, skip, follow). Later: learn from searches too, and keep it with the account so a new phone starts where the old one left off.

## Speed in India (planned, not set up)
- A CDN for Reels and Live video, so videos don't stall in India.
- A server closer to India for chats, for example in a Mumbai region. Nothing paid is switched on and no server moves until Suneel says yes.

## CineChat (switched off for now)
- CineChat is hidden from the Live tab; its code stays (commented out in src/screens/Live.tsx) to bring back later.

## Songs on a live (built, in the next build)
- The host taps the music button, picks a song and it plays for everyone watching, with no tags. A card shows the song with an on/off switch and a volume slider (no automatic lowering when the host talks).
- Filters button: None, Warm, Cool, Glow, Mono, drawn over the video for the host and every viewer.
- Each phone plays the song itself, in step with the host (from the server's clock), so it stays clear and doesn't cover the host's voice. Viewers can mute the song on their own phone.
- The 4 songs in server/music were made for Huddle (by code), so they're free to use. Add more only with a licence that allows use in a live app. No film or label songs until licence deals (docs/INFRASTRUCTURE.md, section 5).
- Later: more songs, a bigger paid royalty-free library, then licensed songs; filters that change the video itself so saved clips keep them.

## Hiding and blocking on Live (built in iPhone build 65 / Android build 31)
- Three-dots menu on a live: "Don't show this", "Block this host" and Report. Settings › Blocked lists everyone blocked, with Unblock.
- Later: unblock from the host's profile page too.

## Share your live (planned, not in builds 66/32)
In Suneel's words: "వాళ్ళ లైఫ్‌ని స్పెసిఫిక్‌గా ఫ్రెండ్స్‌కి కూడా షేర్ చేయాలంటే, లైవ్ కార్డ్స్ లాగా వాట్సాప్‌లోనో, ఇన్‌స్టాగ్రామ్‌లో షేర్ చేయడానికి ఉండొచ్చు."
- A **Share live** button for the host makes a live card: photo, name, topic and "Live now".
- Share it to WhatsApp, an Instagram story or other apps. The link opens that live in Huddle, or the download page for people without the app.
- Post the same card to the host's own Huddle Status, so their contacts see they're live.

## Switched off for now

**Live Connect (one-to-one video calls with strangers by topic)**, switched off 2027-01-01. Hosts would sit waiting with few
users, and private stranger calls need heavy safety work. Connect is now Find a friend only, and Reels shows who's live.
- The code stays: `src/screens/LiveConnect.tsx`, `LiveCall.tsx` (`Connecting`, host `mode: 'call'`) and the server's `live/online` and `live/connect`.
- To bring it back: add the "Host Live Connect calls" option to `GoLiveSheet` (src/screens/LiveApply.tsx) and a Live Connect tile to the Connect tab (src/screens/Live.tsx).
- If it comes back: hosts get a ring when someone connects (so they needn't keep the screen open), "Still there?" after 30 minutes, callers get "Tell me when someone's free", and the ID check happens at the first withdrawal.

## Private lives: before real money
- Today the blur is done on the viewer's phone: a changed copy of the app could skip it. Before real coin purchases, the server should stop sending the video to anyone who hasn't paid (LiveKit's server API can remove them from the room, or give them a pass that can't see the host's video).
- Later: scheduled private lives ("Private live at 9 pm · 50 coins") with tickets bought ahead, and a monthly pass for one host's private lives.
