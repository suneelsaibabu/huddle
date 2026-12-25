// A list that's still gliding after a swipe should let a tap through to what's under the finger, as in today's apps.
// React Native's ScrollView takes that tap for itself, just to stop the glide, so a card can't be picked until the list
// stops. This changes that one line in its JavaScript (bundled by Metro, so it works in Expo Go too). It runs after
// every install and does nothing if the change is already there.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../node_modules/react-native/Libraries/Components/ScrollView/ScrollView.js', import.meta.url));
const from = `      // The scroll view should receive taps instead of its descendants if:
      // * it is already animating/decelerating
      if (this._isAnimating()) {
        return true;
      }`;
// While the list still moves fast, a touch only stops it, as on iPhone. Once it's slowing down, a tap goes through.
const to = `      // Huddle: while the list still moves fast, a touch only stops it; once it's slowing, a tap goes to what's under the finger (scripts/tap-while-scrolling.mjs).
      if (this._isAnimating() && this._lastMomentumScrollEndTime < this._lastMomentumScrollBeginTime && global.performance.now() - this._lastMomentumScrollBeginTime < 400) {
        return true;
      }`;
// An earlier version let every tap through, even while the list was moving fast.
const older = `      // Huddle: a tap while the list is still gliding goes to what's under the finger (scripts/tap-while-scrolling.mjs).`;
const source = readFileSync(file, 'utf8');
if (source.includes(to)) console.log('ScrollView already lets taps through while gliding.');
else if (source.includes(from)) { writeFileSync(file, source.replace(from, to)); console.log('ScrollView now lets taps through while gliding.'); }
else if (source.includes(older)) { writeFileSync(file, source.replace(older, to)); console.log('ScrollView now stops on a touch while fast, and lets taps through while slowing.'); }
else { console.error('ScrollView changed in this React Native version: scripts/tap-while-scrolling.mjs needs a look.'); process.exitCode = 1; }
