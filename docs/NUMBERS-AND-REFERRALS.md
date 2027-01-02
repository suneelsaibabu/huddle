# Numbers, dashboards and invite rewards

What Huddle counts, who sees what, and how invite rewards work. This is for checking later that the app still matches what was decided.

Decided on Dec 28–29, 2026.

---

## 1. Owner dashboard (Huddle's owner only)

**Where:** `/stats` on Huddle's server.
- On the Mac running the server: `http://localhost:8787/stats`.
- On a phone: the server's internet address plus `/stats`. While testing that's the Cloudflare tunnel link, which changes every time the tunnel restarts. Once Huddle is hosted, it's a permanent address like `https://api.<your-domain>/stats`.
- Off the Mac it asks for a password: `HUDDLE_STATS_PASSWORD` in `server/.env`, at least 12 letters (20+ once it's public). Without one, `/stats` opens only on the Mac.
- After 10 wrong tries in 15 minutes it locks for 15 minutes.
- `/review` (reports and sign-ups) still opens only on the Mac.

**What it shows**, for the last 7, 30 or 90 days, all **exact numbers**:
- **People:** using Huddle today, this week and this month; new people; how many come back after 1, 7 and 30 days; charts for each day.
- **Money:** paid for each product (Live coins, Live Plus, promotions, and later business plans and invite credit), and the AI cost against the daily cap.
- **Live:** lives started, Star lives, Live opened, lives watched, gifts, Live Connect calls, charity gifts, coins bought.
- **Businesses:** pages (live, checked by website), followers, people on teams, customer chats and messages, booking requests and confirmed, follower posts, promotions (live, scheduled, turned down) and their views.
- **Groups:** groups (and how many are public), members in groups, private trip chats, group messages, and groups by kind.
- **Features used:** times and people-days for chats, messages, groups, calls, Ask AI, Status, Reviews, deals, Live, businesses, bookings, seat and ticket requests, pages published, promotions, follower posts, docs, location.
- **Downloads** aren't counted by Huddle: see App Store Connect (Analytics) and Google Play Console (Statistics) once Huddle is in the stores.

**Code:** `server/usage.mjs` (counting), `server/ownerStats.mjs` (the page), `src/core/usage.ts` (phone side). Saved in `server/data/usage.json`.

## 2. How your business is doing (business owners)

**Where:** the top of **Business account** in the app, once the page is live. For now only the owner sees it, not managers.

**What it shows**, for the last 7 or 30 days:
- Page views (each person once a day; the owner's own visits don't count).
- Followers and new followers.
- New customer chats, booking requests, and how many were confirmed. The owner's own test chats don't count.
- Seats and tickets asked for.
- Charts of views, and of chats and bookings, for each day; the busiest day.
- Team: chats, replies, and how long customers waited for a first answer.
- Posts to followers and how many people saw each one.

Business card (promotion) results stay under **Business cards**.

**Code:** `pages.stats` in `server/pages.mjs`, route `pages/stats`, and `src/screens/BusinessStats.tsx`.

## 3. Privacy rules

- Only totals are counted, never names, phone numbers, messages, contacts or places.
- Each phone is counted with a code that changes every day (one for each week and month too), made from a secret only the server knows. Past days keep only the counts.
- **Help improve Huddle** in Settings → Privacy turns counting off. It's on by default.
- The owner sees exact numbers. **Businesses** see "under 10" for page views and follows, and "under 20" for post views. No customer names appear anywhere in their numbers.
- Deal stats for companies (Reviews) keep "under 10".
- Ad and deal stats are never sold person by person.

## 4. Money

- Every purchase is a **test purchase** until real payments are on. The dashboard marks them "test".
- Live coins and Plus are added up in US dollars only for now. Other currencies aren't added yet.
- Business plan purchases aren't counted on the dashboard yet.
- Real payments need: Apple in-app purchases (maybe through RevenueCat), Google Play, and Stripe for business payments. Once they're on, their own reports are the true totals, with fees.

## 5. Invite rewards (built Dec 29, 2026)

**The old version** was "Get $3.00" credit toward bookings, saved only on the phone. It didn't work: the server never checked the code, and bookings are no longer paid in the app. It's being replaced.

**The new rule:**
- A friend joins with your invite code. Nothing is given yet.
- When the friend makes their **first purchase** in Huddle (Live coins, Plus or a promotion), **both of you get $3 Huddle credit**.
- Credit is spent **inside Huddle** on Live coins, Plus or promotions. It is not cash.
- Why it's safe: fake accounts can't farm it, because each one has to pay first. The reward comes out of money already earned.
- The server checks every code. A person can't use their own code, can use only one code, and only before their first purchase. Each person gets the reward once per friend.
- The owner dashboard shows invites used, rewards given, and credit given and spent.

**Cash out: later, not built.** After real payments are on, credit could be cashed out through Stripe Connect or PayPal. That would need a minimum (around $20), bank details, US tax forms for anyone paid $600 or more in a year, and fraud checks.

While testing, first purchases are test purchases, so rewards are test credit too.

**How it's built:**
- `server/referrals.mjs` keeps codes, who invited whom, and credit, in `server/data/referrals.json`. Codes are made by the server (HU and 6 letters or numbers).
- Routes: `GET /ai/referral` (your code, credit, friends) and `POST /ai/referral/use` (use a friend's code).
- **What counts as a first purchase:** a Live coin pack or Plus bought (`live/buy`), or a promotion that goes live. A promotion that's turned down, or that AI couldn't check, gives the credit back and doesn't count.
- **Spending credit:** it's used first, automatically, on Live coins and Plus (US dollar prices only) and on promotions (US prices: 5 hours $5, 1 day $10, 3 days $25, 7 days $50). The confirm screen says "Your Huddle credit pays first."
- A purchase paid only with credit isn't a first purchase.
- The owner dashboard has an **Invite rewards** section: codes used, friends who bought, credit given, credit spent, and credit not spent yet.
- The app: **You → Invite friends** shows your code, credit, friends who joined and friends who bought. You can type a friend's code there before your first purchase.

## 6. Still to do

- Show business numbers to managers in their Work screen.
- Count business plan purchases and Live purchases in other currencies on the dashboard.
- Real payments (Apple, Google, Stripe). The user creates those accounts and keys.
- A real sign-in for `/stats` once the server is hosted, if a password alone isn't enough.

## Clear voice-to-text (decided 2026-12-29)
- Voice typing for Huddle AI goes through the server (OpenAI speech-to-text, about $0.006 a minute) because it hears accents and mixed languages far better than the iPhone's own.
- **First 15 days after sign-up: full clear voice**, so people get used to it (capped at 60 minutes a day only so a stuck recording can't run up the bill).
- **After 15 days, free:** 2 clear minutes a day, then the iPhone's own speech-to-text (free to us).
- **Huddle Plus:** clear voice included, up to 60 minutes a day. No extra price: even heavy use (10 min a day) costs about $1.80 a month.
- Rough cost: a new person using 5 minutes a day for the 15 days costs about $0.45 once.
- OpenAI key `huddle-aws`: audio only, $10 a month hard limit while testing. Raise to $100–200 before launch, from the testing week's real use.
- Code: `clearVoice` in src/core/aiLimit.ts; the server checks it in hearSpeech (server/ai.mjs).

## CineChat photos, videos and voice notes (2026-12-29)
- Private chats only. Photos about 300 KB; videos up to 30 seconds and 6.5 MB; voice notes up to 60 seconds.
- AI check before anything shows: about $0.001 a photo, $0.003 a video (3 frames), $0.006 a minute of voice. Inside the $2-a-day cap.
- Up to 60 MB a day from one person. Nothing in someone's first day on Huddle. Kept 7 days.
- Turned down by AI = never shown, and a strike (24 hours off CineChat; a week if again within 90 days).

## CineChat Live (decided 2026-12-29)
- Watching and commenting: free for everyone. **Starting a live: Huddle Plus only.** The person who starts it is the host (admin).
- Plus host: 1 live a day, up to 2 hours, up to 50 watching, host + 3 speakers on stage. Ends by itself when the host leaves or no one watches for 5 minutes.
- Live Pro (later, paid on top of Plus, about $9.99 a month US): up to 500 watching.
- Cost on LiveKit Cloud: about $0.0005 per person per minute (5,000 free minutes a month). A 2-hour live: 10 watching about $0.60, 50 about $3, 500 about $30.
- Plus brings in about $4.24 in the US after Apple's 15%, and about $1.50 in India. So on LiveKit Cloud a host who goes live often costs more than Plus brings in.
- **Plan for profit:** before launch, run LiveKit on our own server (it's free, open source). Then we pay only for data, much of it included in the server's monthly price, and a live costs a few cents. Measure in TestFlight first.

## Business tracking on /stats (2026-12-30)
- A month dropdown with bars for each day: people, new people, AI spent, money in, and profit or loss.
- Profit = money in, less Apple's or Google's 15%, less AI (Claude + voice), less fixed costs spread over the month: server and backups about $14 a month, Apple $99 a year, web address $11.20 a year.
- Daily numbers are kept 120 days. Money is test purchases until real payments are on.

## Free Plus trial (2026-12-30)
- New people get Huddle Plus free for their first 15 days (HUDDLE_PLUS_TRIAL_DAYS on the server). Then they go back to Free by themselves and are never charged.
- One trial per account. Trial people are not counted as paying on /stats; "started Plus" counts only real plans, with how many came from a trial.
- Huddle's daily AI limit on the live server is $5 a day (HUDDLE_AI_DAILY_USD).

## Reviews polls and interest by place (2026-12-30)
- Reviews poll votes are saved on Huddle's server (`server/data/poll-stats.json`): one final vote per person per poll, totals shown to everyone. The app shows percentages only, no vote counts.
- City and state are kept with votes, and with shown / opened / Tickets or Buy taps (`deal-stats.json`), only when Help improve Reviews is on.
- Owner report: `/review` → "Reviews polls by place" and "Interest by place", plus `/review/polls.csv`. Places under 50 are folded into the state, then the country.
- Meant to be sold as numbers only to businesses (see FOR-BUSINESSES.md). Needs the privacy policy and Apple App Privacy answers updated first.

## Splits (2026-12-31)
- Free for everyone. The math (shares, balances, simplifying debts) runs on Huddle's server with no AI and no cost.
- AI is used only when someone types or says a bill ("I paid 60 for dinner, split 4 ways") or sends a bill photo. Both use Claude Haiku: about 0.1–0.2 cents a request. Each counts as one AI answer for the day, so the daily free limit covers it.
- Spotting "I paid 40 for pizza" in a chat happens on the phone at no cost; AI runs only after the person taps Add.
- Kept on the server in `server/data/splits.json`. Bill photos are not kept, only the items read from them.

## Live: free calls, 15 free host days (decided 2027-01-01)
- **Callers pay nothing for now.** The 7-day Live Connect trial, the 5-minute call limit and the 10 skips a day are switched off (`callsAreFree` in src/core/livePlans.ts). Set it to false to bring back the trial and Plus.
- **Hosts get 15 free days**, counted by the server from their first live (server/data/hosts.json), so reinstalling doesn't start them again. Go Live shows "Become a host · 15 days free", then the days left.
- **After day 15 nothing is blocked yet:** there's no host plan in the App Store. When one exists, day 15 opens the plan page, with reminders on days 12 and 14.
- Watching lives and Reels stays free for everyone. Coins are still for gifts.

## Hosting is free; Huddle takes a share of gifts (decided 2027-01-01)
- **No host plan.** This replaces the 15 free host days. Huddle earns only from gifts.
- Of every payment a fan makes for coins: **Apple or Google take 15%** (their small-business rate; Huddle must join Apple's App Store Small Business Program and Google's 15% tier, or the fee is 30%). **The host gets 60% of what's left, and Huddle keeps 40%.**
- Example, $0.99 for 100 coins: store $0.15, host $0.50, Huddle $0.34. So a host earns 51 coins for every 100 coins of gifts (`storeFee`, `hostCut`, `hostShare` in src/core/livePlans.ts).
- Huddle's 40% pays for live video, bank payout fees (about $0.25 a payout plus about $2 a month per paid host with Stripe Connect), safety checks and running the app.
- **Withdraw:** a minimum of about $10 in each country's money, up to once a week. Not built yet: it needs Stripe Connect and a lawyer first. Until then earnings are counted and kept on the server (server/data/wallets.json).
- The "Being a host" page shows the split to hosts, so they can see what the store takes, what they get and what Huddle keeps.

## Scheduled messages (2027-01-01)
- Anyone can schedule a message in a chat, from a minute to a year ahead; up to 20 waiting per chat. Free.
- The server sends them at their time (checked every 20 seconds), even when the phone is off. Kept in server/data/scheduled.json; deleted with the account.
- Saying it ("wish Sundar happy birthday Friday at midnight") uses Claude Haiku once to pick out the words, day and time: about 0.05 cents, counted as one AI answer for the day. Typing it costs nothing.

## Private lives (decided 2027-01-02)
- The host picks a price (10, 20, 50, 100, 200 or 500 coins) and when it goes private: 5, 10 (already picked) or 20 minutes, or their own time from 1 to 60. They can add 5 minutes, go private now, or go public again at any time.
- Until then the live is free, with a countdown for viewers (bigger in the last minute), a Follow button and Pay now.
- After that, people who paid, top fans (100+ coins in gifts on that live) and the host watch. Someone who scrolls in later gets 30 seconds free, once. Everyone else sees it blurred with no sound.
- **Pay once per live.** It covers that one live, even after leaving and coming back or if it goes private again. The host's next live is a new payment.
- Money splits like gifts: store 15%, then the host gets 60% and Huddle 40% (`hostEarns`).
- The owner stats count "Private lives paid for" (`livePrivatePaid`).
