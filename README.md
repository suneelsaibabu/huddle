# Huddle

Chat with a friend, get private AI help, and plan together in the shared Together Tab.
One codebase for iPhone and Android, built with Expo (React Native) and TypeScript.

## Run it

    npm install
    npm run web          # in a browser
    npm start            # then open it on a phone or simulator from the menu
    npm test             # booking rules, AI privacy, chat server
    npm run typecheck
    npm run preview      # builds the shareable web preview into dist-preview/

To get an installable app without Xcode or Android Studio, use Expo's cloud build: `npx eas-cli build`.
It needs an Expo account, and iPhone builds also need an Apple Developer account.
Change `com.example.huddle` in `app.json` to your own ID first.

## Two real phones

1. Run `HOST=0.0.0.0 npm run server` on a computer on the same Wi-Fi.
2. On both phones open You, enter `http://<computer's address>:8787` and the same room code.

## Huddle AI with Claude

1. Copy `server/.env.example` to `server/.env` and put in your company's Claude API key from [platform.claude.com](https://platform.claude.com). Set a monthly spending limit there too.
2. Run `HOST=0.0.0.0 npm run server`.
3. Start the app with `EXPO_PUBLIC_HUDDLE_SERVER=http://<computer's address>:8787 npm start`.

Simple requests are handled on the phone. The rest go to Claude Haiku, or to Claude Opus for the first few answers of the day with Plus. People don't connect an AI of their own.
Free and Plus limits for each group of countries are in `src/core/aiLimit.ts`, and business plans are separate, in `src/core/directory.ts`. The server counts each phone's
answers and stops everyone once the day's dollars are spent (`HUDDLE_AI_DAILY_USD`). Add a Google key to find real places, such as a dentist nearby; without one they are samples.
Add a free Ticketmaster key to find real concerts, games and shows with "Buy tickets" links. People pay on Ticketmaster's site. Read its developer terms before earning money from this: they limit making money from the API.
The Health, Politics and other topic cards on Status get real news: Claude searches the web and writes a short summary with links, shared by everyone with the same topic, language and country for six hours.
Web search must be allowed in your Claude Console. Each new summary costs about 2 to 3 cents, and news can use at most half of the day's dollars.
More languages are translated by Claude Haiku the first time anyone picks one, for a few cents, and then shared by everyone. Have a native speaker check one before you advertise it.
Claude Opus needs 30-day data retention on your Claude account.
Before launch: real sign-in, because a new phone pass is free and brings new answers; Apple's and Google's receipts for Plus, which also say the country that sets its limits; a database; `https` hosting;
a privacy policy that names Anthropic and Google; and a check of Google's rules for showing and keeping place details.

## The business demo

The sample airline, hotels, restaurants, drive-through and stores show how a business connects a large system. With the server on:

1. Claude picks what to look up from a short list, such as "my bookings" or "find products" (`server/desk.mjs`).
2. The server checks who the customer is, then calls the business's API for just those records (`server/airline.mjs`, `server/shop.mjs`).
3. Claude answers from only what came back. An answer with a price, time or number of 10 or more that wasn't looked up is not shown.
4. Bookings, purchases and changes happen only after the customer's yes, at the exact price they saw.

Each pretend business's system (`server/airline-api.mjs`, `server/shop-api.mjs`) starts with the server. They hold thousands of other made-up customers, and everyone who tries them gets something of their own to ask about.
To connect a real one, write its version of `airline.mjs` or `shop.mjs`, and pass `sendCode` to `makeDesk` so check codes go to the customer's phone by text. Until then, codes show on screen, so use made-up records only.

At the drive-through, Tumbleweed Burgers, customers pick a location (one page for the restaurant, with a menu, prices and wait for each location), order in the chat, choose how to pay, get a pickup number, and tap "I'm here". Its distances and payments are samples. A real one needs the phone's location, a payment company, a pickup lane or window, and its kitchen system must take orders by API.

## Seats, food and My bookings

When booking a flight, customers pick a seat on the plane's seat map (extra-legroom rows cost more) and can add a meal, snack box or bag. Tables can come with food ordered ahead from the menu, and rooms with parking, late check-out or an airport pickup. In the Together Tab, both friends pick seats and popcorn or drinks before the two yeses.
Everything booked shows in **You → My bookings**, with the movie's poster or the business's logo. Each booking can change seats, change food and extras, or be cancelled. The business's rules (free until a set time, then a fee, then no refund; a late seat-change fee; when changes close) are shown first, with the exact fee or refund, and nothing changes until the customer taps Confirm. If the fee changes in the meantime, the change is refused and shown again.
Huddle AI does the same on request ("move me to an aisle seat", "cancel Friday's tickets", "add 2 popcorn to my movie"), worked out on the phone: it shows what changes and any fee, and waits for the tap. Movie tickets booked with a friend stay in that chat, so both phones see a change, and only whoever paid can change or cancel them.
Businesses set their rules and upload their logo in Huddle for Business → Your data, and see new bookings, changes and cancels in their bookings inbox; a brand's logo shows at every location unless the location's owner sets its own picture. My bookings → "What businesses see" shows what this phone sent each sample business.
All of it is a test: no money moves, the sample businesses' systems aren't told (the sample server doesn't store seats or food yet), seats taken are made up, the logos and posters are drawn on the phone, and an uploaded logo stays on that phone. See `src/core/bookings.ts` and `src/core/pictures.ts`.

## About the test server

The server is for testing: no accounts, no encryption, and messages are lost when it stops.
Installed release builds block plain `http` addresses by default, so use an `https` address there.

## How it fits together

- `src/core/room.ts`: the shared chat and booking rules. Both phones replay the same events.
  A booking needs the friend's approval, then the payer's approval of the exact total.
- `src/core/session.ts`: one conversation. AI results stay here until the person taps Share.
- `src/core/aiChat.ts`, `src/screens/AskAI.tsx`: the AI tab, a private chat with AI. A result goes to a friend only after the person taps Share with that friend.
  For food, AI asks who it's for: an order just for this person is filled in and approved right there, with no friend.
- `src/core/assistant.ts`: the built-in helper. Neither it nor Claude can send, book or pay.
- `src/core/aiServer.ts`, `claudeTasks.ts`, `server/ai.mjs`: Huddle AI through the server, which holds the keys and the limits.
- `src/core/news.ts`, `server/news.mjs`: topics for the Status cards, and the news summaries. A story is shown only if its link was in the search results.
- `src/core/events.ts`, `server/events.mjs`: finds concerts, games and shows, and sends an event's card to a friend. "Buy tickets" only opens known ticket sites.
- `src/core/airline.ts`, `shops.ts`: the sample businesses on the phone. `airlineLive.ts`, `shopsLive.ts`: the same chats answered through the server.
- `src/core/places.ts`: finds any kind of place and sends its details card to a friend.
- `src/core/catalog.ts`: made-up movies, theaters and prices.
- `src/core/rides.ts`: Uber trips, also for someone else ("book a cab for my dad in India", with sample rupee prices). After the payer approves, their phone opens Uber's link; they confirm and pay there.
  Before release, add an Uber client ID, map coordinates for addresses, and Uber's approved price API.
- `src/core/food.ts`: food orders, with made-up restaurants. The payer places a test order in Huddle and follows a sample delivery, sped up to under two minutes.
  A person can also ask a friend to pay: the friend gets the order in the chat, and only their yes places it.
  Dishes can be added until the driver picks the food up, but not taken off once the restaurant starts. Any change needs a new yes from the payer. No money moves and no food comes.
  Food and rides can be for anyone in any country (`src/core/countries.ts`), and a booking can be sent to a friend, who then sees the same live card.
  A ride opens the real Uber app. The test ride in Huddle shows the screens a connected Uber account would fill.
  Once it's picked up, the driver's details show and the person can leave instructions. The driver is made up.
  Real menus, ordering, payment and driver tracking need Uber's approved API and a payment provider. A pay link for someone outside Huddle needs a server.
- `src/rideTracker.ts`: live ride sharing. Friends get distance and time left, never coordinates. It needs Huddle open.
- `src/screens/Composer.tsx`, `src/voice.ts`: the ✦ button. Tap to type to private AI, hold to talk. Speech uses the phone's own recognizer,
  which may send audio to Apple or Google. The web preview plays a sample instead.
- `src/core/talk.ts`: spoken conversations, like a phone call with AI ("Talk out loud" in the AI tab, private AI and business chats). It listens,
  answers about a second after the person stops talking, speaks, and listens again until they say bye, tap End or stay quiet for a minute.
  On iPhones talking over the AI interrupts it (the phone cancels its own voice from the microphone); elsewhere a tap does. Answers to Claude
  are asked to be one or two spoken sentences. `src/screens/TalkView.tsx` fills the AI tab while talking, `src/screens/TalkBar.tsx` shows it above
  other pages, `src/core/spoken.ts` turns cards into words and `src/speak.ts` says them with the phone's own voice.
  Full builds use the phone's own speech recognizer. Expo Go has none, so there `src/recorder.tsx` records, `src/core/speechGate.ts` hears from the
  loudness when the person stops, and Huddle's server turns the recording into text with OpenAI's speech-to-text (`server/hear.mjs`, needs
  `OPENAI_API_KEY`). Without that key, Expo Go can still type and hear answers out loud. The web preview hears sample lines.
- `src/core/recall.ts`: finds past messages by friend, day and words, on the phone. With Huddle's server, and only if the person lets AI read chats,
  Claude answers from the messages found (`POST /ai/recall`).
- `src/core/aiLimit.ts`: the free daily AI limit, Huddle Plus and top-ups, with sample prices. Purchases are tests: before launch, connect
  Apple's and Google's in-app purchases. The server keeps the count when there is one; a count on the phone can be reset by reinstalling.
- `src/core/business.ts`: the chat every business page shares. `airline.ts` and `shops.ts` hold the made-up businesses, and `directory.ts` lists them with the business plans.
- `src/core/listing.ts`: a business's own data that customers' AI answers from: menu or products, deals, and every location with its hours and map point.
  Businesses never pay for AI answers. Each customer's own Huddle AI asks, and a question to a business's system counts as one of the customer's answers.
  Hours, deals, prices and "near me" come straight from the listed data on the phone, for free, and anything it can't answer offers the business's chat or a call.
  Plans (Free, Local, Chain, Brand) are priced on locations, how often the data syncs (upload, daily, hourly or a live link), people answering chats, and call minutes.
  A brand, such as a chain of franchises, pays for its page, shared menu and deals, with no locations of its own. It invites each location's owner with a code,
  and the owner pays for the Location plan: that location's hours, local menu changes, bookings, chats and calls. Customers see a location only while its owner pays.
  A business types its data in, uploads an Excel or CSV sheet, or links a file or its own system. Links aren't read yet: a live link updates sample prices and stock.
  A real business needs a server that checks who owns it, connects its own data, checks who the customer is, and takes payment.
- `src/core/ads.ts`, `src/adVideos.ts`: business posts, paid ads and the Huddle spot on Status, where businesses pay to show videos of up to 30 seconds.
  A business can pick a topic, a country and a language. The phone picks the ads, those that match come first, and they take turns each hour.
  Apple requires in-app purchase for ads bought in the app to show in the app, so connect that before charging. Videos also need hosting and a check before others see them. Ads are picked on the phone from Status cards and posts, never chats, health or politics.
  Real ads need a server, a check of each ad, payment, and each country's ad and age rules.
- `src/core/groups.ts`: community groups with sample members. `groupName.ts` gives every group the same style of name, such as "Delhi → Chicago".
  Groups made here stay on this phone. Sharing them with other people needs a server.
- `src/core/language.ts`: the app's words in English, Telugu, Hindi, Spanish and Italian. Drafts: have native speakers check them.
  Status, calls and the Connect AI screen are still in English.
- `src/core/moreLanguages.ts`: more languages, translated by Claude with the person's own key the first time, then saved.
  For a public release, translate these once yourself and ship them, so nobody needs a key.
- `src/core/languageRequest.ts`: "switch to Telugu", in any of the built-in languages. The bar on top of every page is `src/screens/TopBar.tsx`.
- `src/core/understand.ts`: short requests to AI in those languages, also in English letters. Claude, when connected, answers in any language.
- `src/core/docs.ts`, `src/screens/DocView.tsx`: docs and sheets in a chat. The paperclip by the message box sends a Word (.docx), Excel (.xlsx), CSV or text file, or starts a new doc or sheet.
  Anyone in the chat can tap a line or cell to change it, and everyone sees the newest version. Edits use what the person saw, so a change typed over someone else's newer one is skipped, not lost.
  Asking AI to change it shows the changes only to the person who asked, until they tap Save. Simple requests ("add a line for Friday's budget", "set B2 to 40", "add a total") are handled on the phone;
  the rest go to Claude through the server (`src/core/docAI.ts`, `POST /ai/doc`) and count as one answer.
  `src/core/officeFiles.ts` and `zip.ts` read and write the files with no extra library. Only words and values come across: formatting, pictures, formulas and other sheets stay in the original.
  The download button saves a Word or Excel copy on the web and opens one in another app on a phone. Shared docs live in the chat's events, so like chats they aren't kept yet.
- `src/core/chatCommands.ts`: “mute this chat”, “unarchive Maya” and similar, handled on the phone.
- `src/screens`, `src/ui`: what you see.

## Not real yet

Notifications (so muting only quiets the unread badge), sign-in codes (shown on screen, no text is sent), movie listings, Uber prices and pickup times, restaurants, menus, food orders and drivers, tickets and payment, audio and video in calls,
friends' status updates, news and market cards on Status (`src/core/news.ts`), and ChatGPT. Chats aren't saved when the app closes.
