# Huddle: from code to the App Store

A to-do list. Tick each box when it's done.

## 1. Build the app (Claude)
- [x] App ID `org.huddlechat.app`, build settings in `eas.json`, Expo signed in
- [x] First build (1.0.0, build 2) on 2026-12-30
- How: `npx eas-cli@latest build --platform ios --auto-submit`. A build takes 15–30 minutes, and each one gets a new number by itself.

## 2. Send it to Apple (Claude)
- [x] Uploads to App Store Connect (app 6853991871). Apple processes it in 10–30 minutes.

## 3. Test with TestFlight
- [x] Installed on the owner's iPhone (internal testing)
- [ ] External Testing group with the **Public Link** turned on. Apple reviews the first build, in about a day.
- [ ] Put the public link on the server as `HUDDLE_TESTFLIGHT_URL`, so invite cards open TestFlight
- Note: each TestFlight build works for 90 days. A new build starts a fresh 90 days.

## 4. The App Store page (owner fills it in, Claude writes it)
- [ ] Name: change "Huddle (26abde)" to an available name, such as "Huddle: Chat & AI"
- [ ] Subtitle, description and keywords (Claude writes them)
- [ ] Screenshots for a 6.7-inch iPhone (Claude can make them)
- [ ] Publish huddlechat.org, with the support page and privacy policy
- [ ] App Privacy answers (Claude gives the exact answers)
- [ ] Age rating answers (Claude gives the answers)
- [ ] Price: Free, with in-app purchases
- [ ] A review account: a test number and code so Apple can sign in

## 5. Real payments (required before release)
- [ ] The owner signs the **Paid Apps agreement** in App Store Connect (bank and tax)
- [ ] The owner sets up the in-app products: Plus monthly and yearly, top-ups, search packs, Live coins, business plans
- [ ] Claude connects the app to Apple In-App Purchase, in place of the test purchases
- [ ] Google Play billing, if Huddle goes on Android

## 6. Before-launch fixes
- [ ] Upgrade Twilio before the trial ends (2027-01-28), so sign-in codes keep working
- [ ] TMDB: business plan ($149 a month), or keep Huddle's own film photos (in use now)
- [x] GIPHY key for GIF search (beta, 2026-12-30)
- [ ] Ask GIPHY for a production key (free): developers.giphy.com → Dashboard → Upgrade to Production
- [ ] Help & feedback in the app
- [ ] LiveKit on Huddle's own server, so lives stay cheap
- [ ] Child-safety (CSAM) scanning, before photos in CineChat rooms are turned on
- [ ] Sound and video for friend calls
- [ ] Decide: Plus users get 1 live a day per language room, or 1 in total?
- [ ] Raise the OpenAI cap; set AWS billing currency to USD
- [x] Unlicensed `red-carpet.jpg` removed

## 7. Send for review (owner clicks, Claude prepares)
- [ ] App Store Connect → Huddle → pick the build → **Add for Review** → **Submit**
- Apple reviews in 1–3 days. If something is rejected, Claude fixes it and we send it again.

## 8. Release
- [ ] After approval, tap **Release**, or set it to release automatically
- [ ] Put the store links on the server: `HUDDLE_APP_STORE_URL` (and `HUDDLE_PLAY_STORE_URL`), so invite cards go straight to the store

## Android: Google Play internal testing (friends in India)
- [x] First Android build started on Expo (2026-12-30, versionCode 2, signing key kept on Expo).
- [ ] Owner: open a Google Play developer account at play.google.com/console (one-time $25, with ID check).
- [ ] Owner: in Play Console, Create app named Huddle, free, then go to Testing > Internal testing.
- [ ] Owner: upload the first .aab by hand (Google requires the first one to be manual). Claude gives the file.
- [ ] Owner: add testers' Gmail addresses (up to 100) and share the opt-in link.
- [ ] Later builds: a Google service-account key so Claude can send builds with `eas submit` (owner makes the key).
- [ ] Before public release: Google Play billing, store page, data-safety form, content rating.
- [ ] Play Console, App content > Full-screen intent: declare that Huddle is a calling app (friends' voice and video calls ring full screen, like a phone call). Without it, Android 14 and newer show calls only as a notification. Claude fills the form; owner presses Submit.
