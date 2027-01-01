# Huddle infrastructure plan

Written 2027-01-01. **This is a plan only.** Nothing here is signed up for, switched on or moved until Suneel says yes
to each step. Prices are rough public prices or marked "check". Always check the real price before buying.

**The goals, in Suneel's words:**
- Live streaming must never stall and must stay clear.
- People must show up reliably: online, ringing, in lists.
- Texting must be easy and never slow.
- The App Store release is worldwide, so this must work from anywhere.

---

## 1. What Huddle runs on today

| Part | What it is today | Where |
|---|---|---|
| Main server | One Lightsail machine: 2 CPUs, 2 GB memory, 59 GB disk (7% used). Runs everything except video. | AWS **Ohio, USA** (us-east-2) |
| Data | JSON files on that machine's disk (about 2.5 MB now): chats, groups, people, calls, pushes. Written after changes. | Same machine |
| Chats | The phone asks the server for new messages: every **3 seconds** in an open chat, less often elsewhere (10 s – 60 s). This is not instant push. | Ohio |
| Pictures and voice notes | Inside the chat data (as text). | Ohio |
| Calls, group calls and lives | **LiveKit Cloud**, on the free Build plan (5,000 minutes a month). Each phone connects to LiveKit's nearest edge, and LiveKit carries the video between edges. | LiveKit's worldwide edges |
| Ringing when Huddle is closed | Apple VoIP pushes (iPhone) and Expo/Firebase pushes (Android). | Apple / Google |
| Sign-in codes | Twilio. | Twilio |
| AI | Claude (Anthropic) and OpenAI, called from the server. | USA |

**Why chats feel fast today between India and the USA:** a message is small. The trip India → Ohio → India takes
about a quarter of a second. The real wait is the 3-second check: a message can take up to 3 seconds to show on the
other phone. It feels fine with a few users. It gets worse, and costs more, with many.

---

## 2. Weak spots, most serious first

1. **Live video stops when the free minutes run out.** At 5,000 LiveKit minutes a month, new calls and lives are
   refused. One live with 50 viewers for 1 hour uses about 3,000 minutes. **This is the biggest risk to "live must
   never stall".** Fix: a paid LiveKit plan before launch (stage 1).
2. **One machine.** Lightsail takes a snapshot of the whole server every night at 00:00 UTC (docs/SERVICES.md). If the
   machine fails, up to a day of chats could be lost, and Huddle is down while it's rebuilt from the snapshot.
   Fix: test restoring a snapshot once (stage 0), then a real database with continuous backups (stage 2).
3. **Chats ask every 3 seconds instead of being told.** This causes up to 3 seconds of delay. It means lots of
   requests with many users, and battery use. Fix: a live connection that pushes each message at once (stage 1).
4. **Pictures live inside the chat data.** Opening a chat downloads them again, and the data file grows fast. Fix:
   keep pictures as files, with a CDN in front (stage 1).
5. **Everything is in Ohio.** For Asia and Europe, each request travels to the USA and back. That's fine for text,
   but slower for opening chats and loading lists. Fix: a second region near India (stage 2), more later (stage 3).
6. **No outside alarm.** If the server stops at night, nobody is told. Fix: a free uptime check that texts or emails
   (stage 0).
7. **Presence ("online", "typing") is worked out from the checks every few seconds.** It can lag or flicker. Fix:
   comes with the live connection (stage 1).

---

## 3. The stages

User numbers are **suggested decision points**, not promises. Move to the next stage when the numbers get close, or
when something in the weak-spots list starts to hurt.

### Stage 0 · Now, before launch (free or nearly free)
- **Test the nightly snapshot once:** make a test server from last night's snapshot, check it starts, then delete it.
- **Hourly copy of the data folder** (it's small: 2.5 MB) to object storage, so at most an hour is lost, not a day.
- **Alarms (look at later; nothing is set up yet):**
  - **Lightsail's own alarm:** emails or texts if the machine itself stops or is overloaded.
  - **UptimeRobot** (free, an outside company): checks the Huddle app itself every minute. The Lightsail alarm can't
    see the app crashing while the machine keeps running, so this one is needed too.
  - **Later, AWS CloudWatch:** make the same alarms there, then switch UptimeRobot off. These are settings outside the
    app, so users notice nothing.
- **Crash and error reports** from phones: already in place ("App error" and "Huddle closed suddenly" lines). Keep
  reading them after each build.
- **LiveKit usage alarm:** already in place (70%, 90%, 100%).
- Cost: about $0 – $5 a month more.

### Stage 1 · Launch, up to about 1,000 people a day
Make live and chat solid:
- **LiveKit paid plan** (check the price on livekit.io), so lives and calls never hit the free limit. LiveKit already
  has edges worldwide, so a viewer in Europe watching a host in India each connect to their own nearest edge.
- **Live connection for chats (WebSocket):** the server pushes each message, "typing" and "online" at once. The
  3-second check stays as a backup when the connection drops.
- **Pictures, voice notes and videos as files** in object storage (for example Cloudflare R2 or Bunny Storage), served
  through a **CDN**. Phones keep what they've downloaded.
- **Bigger main server** if memory or CPU stays above about 70% (check the Lightsail price for 4 GB).
- Cost, rough: LiveKit paid plan (check) + CDN about $1 – $10 a month at this size (Bunny is about $0.03/GB in Asia,
  $1 monthly minimum) + storage a few dollars.

### Stage 2 · Growing, about 1,000 – 50,000 people a day
Be close to people, and never lose data:
- **A real database** (managed PostgreSQL) in place of JSON files, with automatic backups and a standby copy.
- **Second region near India** (AWS Mumbai, or DigitalOcean Bangalore at about $12 – $24 a month per server). It
  serves people in South Asia. The main data still has one home, and the regions pass messages between them.
- **Two or more app servers** behind a load balancer in the main region, so one can restart for an update without
  Huddle going down.
- **Big lives (hundreds to thousands of viewers):** the host streams to LiveKit as now. Past a few hundred viewers,
  viewers watch a CDN stream instead: a few seconds behind, but it never stalls and costs much less. Cloudflare Stream
  is about $1 per 1,000 minutes watched, with free upload. The host and people on stage stay on LiveKit, live in real
  time.
- **Monitoring:** response times, error rates and the busiest screens, with alerts.
- Cost, rough: $150 – $600 a month plus video. Video depends on minutes watched, so check it every month.

### Stage 3 · Big, 50,000+ people a day
- **Regions in the USA, Europe and India** (and later wherever users grow). Each person has a home region for their
  data, and messages between regions travel on the cloud provider's own network.
- **Chat servers that only hold live connections**, separate from the main app servers, so a spike in chats can't slow
  down lives or sign-in.
- **A queue for pushes, AI and other slow work,** so phones never wait on them.
- An on-call rota and a status page.
- Cost: grows with use. Plan on a cost review every month.

---

## 4. How people in different countries talk to each other

| Case | Today | Stage 2–3 |
|---|---|---|
| Text: India ↔ USA | Both phones talk to Ohio. Fast enough: most of the wait is the 3-second check. | Each phone talks to its nearest region. The message passes between regions in a fraction of a second. |
| Text: Europe ↔ India | Both talk to Ohio. It works, with about half a second of travel each way, plus the check. | The European phone uses the USA or Europe region, the Indian phone uses Mumbai, and regions pass messages between them. |
| Call or video call, any countries | LiveKit: each phone uses its nearest edge, and LiveKit links the edges. Already good worldwide. | Same. |
| Live, a few viewers to a few hundred | LiveKit real-time, worldwide edges. | Same. |
| Live, thousands of viewers | Would get expensive and heavy on LiveKit. | Viewers watch through a CDN, a few seconds behind, without stalls. |
| Ringing when Huddle is closed | Apple and Google push services, worldwide. | Same. |

---

## 5. Music on lives

| Stage | What | When (suggested) |
|---|---|---|
| Beta (now) | **Royalty-free library only.** The host picks a song and it plays, with on/off and a volume slider. Only music whose licence allows use in a live app. | With the first songs build |
| Growing | A **bigger paid royalty-free library** (subscription). Still no film or label songs. | When lives happen every day and hosts ask for more choice |
| Big | **Licensed film and label songs**, through deals with labels (for example in India: the big film music labels and their collecting societies) or a licensing partner for apps. This needs contracts, reporting of plays, and usually a minimum yearly payment. | Only when Live earns enough each month to pay the minimum easily. Ask partners for quotes first: prices aren't public. |

Until licensed songs are in place, Huddle must not let hosts play film or label songs through the app. Those lives
could be taken down, and the app warned by the stores.

---

## 6. Becoming a host, and paying to go live (plan only, not built)

**In Suneel's words:** "ఫ్రీగా 15 డేస్ ఇచ్చి, దాని తర్వాత మనీ కట్టాలి లైఫ్‌కి రావాలంటే అలా." Going live is free for 15
days, and after that a host pays a subscription to go live.

- **Name (still open):** suggested "Host". The button stays "Go Live". The first time someone taps it, it says
  "Become a host · 15 days free".
- **The 15 days start when they become a host,** not when they install the app. They're counted in days, with the
  start date kept on the server so reinstalling doesn't reset it.
- **Reminders near the end,** for example on day 12 and day 14.
- **After 15 days,** Go Live opens the plan purchase page.
- **A short host form:**
  - name and profile photo;
  - one category (singing, chatting and so on);
  - the languages they speak;
  - a box to tick saying they're 18+ and accept the rules.

  The blue tick ID check stays separate and isn't part of this form.
- **Who sees a live, in Suneel's words:** "మొదట్లో తక్కువ మెంబర్స్ ఉన్నా అందరికెళ్ళాలి. తర్వాత తర్వాత బేస్డ్ ఆన్
  కేటగరీ ఈజీగా ఫిల్టర్ అయిపోవాలి."
  - **At first:** with few people, every live goes to everyone, with lives in a viewer's liked categories a little
    higher.
  - **Later:** a switch on the server turns on filtering by category, with no new app build.
- The store's own in-app subscription handles the payment, as Huddle's other plans do.

## 7. What to do next (needs Suneel's yes for each)

1. Stage 0: nightly backup and uptime alarm (free or a few dollars).
2. Before launch: choose the LiveKit paid plan.
3. Build the live chat connection (WebSocket) and moving pictures to files + CDN. That's app and server code, in one
   build.
4. Look at a Mumbai or Bangalore server when more people are in India, or when chats feel slow there.
