// Alex, the scripted friend in the demo chat. Alex acts through the same events a real friend would.
import { envelope, findDoc, type Envelope, type Room, type RoomEvent } from './room.ts';
import { insertRow, widthOf } from './docs.ts';

export const alexID = 'demo-alex';

/** The friends in the demo chats. They all follow Alex's script. */
export const demoFriends = [
  { chatID: 'demo', id: alexID, name: 'Alex' },
  { chatID: 'demo-maya', id: 'demo-maya', name: 'Maya', text: 'We should get dinner this week' },
  { chatID: 'demo-priya', id: 'demo-priya', name: 'Priya', text: 'Finished that book. Want to borrow it?' },
];

export function demoHistory(me: string, myName: string, now = Date.now(), friend: { id: string; name: string; text?: string } = demoFriends[0]): Envelope[] {
  const at = (minutesAgo: number) => now - minutesAgo * 60_000;
  if (friend.text) {
    return [
      envelope(me, { type: 'joined', name: myName }, at(95)),
      envelope(friend.id, { type: 'joined', name: friend.name }, at(95)),
      envelope(friend.id, { type: 'message', text: friend.text }, at(90)),
    ];
  }
  // A few older days, so there's something to ask AI about.
  const day = 24 * 60;
  return [
    envelope(me, { type: 'joined', name: myName }, at(366 * day)),
    envelope(alexID, { type: 'joined', name: 'Alex' }, at(366 * day)),
    envelope(alexID, { type: 'message', text: 'The beach house is booked for July' }, at(365 * day)),
    envelope(me, { type: 'message', text: 'Great, I’ll bring the grill' }, at(365 * day - 3)),
    envelope(alexID, { type: 'message', text: 'My sister’s party is on the 9th at 6. Can you bring dessert?' }, at(day + 4)),
    envelope(me, { type: 'message', text: 'Sure, I’ll get a lemon cake' }, at(day + 1)),
    envelope(alexID, { type: 'message', text: 'Free Saturday evening?' }, at(30)),
    envelope(me, { type: 'message', text: "Yeah, I'm free. Movie?" }, at(29)),
    envelope(alexID, { type: 'message', text: 'Anything good playing near us?' }, at(27)),
  ];
}

/** What Alex does next, or nothing. Every reply changes the room, so this always settles. */
export function alexNext(room: Room, me: string, alexID: string = demoFriends[0].id): RoomEvent[] {
  const last = room.messages[room.messages.length - 1];
  if (!last || last.sender !== me) return [];
  switch (last.body.kind) {
    case 'doc': {
      // Alex opens it and adds a line, so the person sees a friend's change arrive.
      const doc = findDoc(room, last.body.docID);
      if (!doc) return [];
      const isTotalLast = doc.kind === 'sheet' && /^total\b/i.test(doc.rows[doc.rows.length - 1]?.[0] ?? '');
      const cells = doc.kind === 'doc' ? ['Alex: I can bring snacks'] : widthOf(doc.rows) > 1 ? ['Snacks (Alex)', '25'] : ['Snacks (Alex)'];
      return [
        { type: 'editDoc', docID: doc.id, changes: [insertRow(doc, doc.rows.length - (isTotalLast ? 1 : 0), cells)] },
        { type: 'message', text: `Opened it and added a ${doc.kind === 'doc' ? 'line' : 'row'} for me` },
      ];
    }
    case 'docUpdate': return last.body.byAI ? [{ type: 'message', text: 'AI’s changes look good to me' }] : [];
    case 'place': return [{ type: 'message', text: 'Got the details, thank you!' }];
    case 'event': return [{ type: 'message', text: 'That looks fun! Thanks for sending it.' }];
    case 'sharedAnswer': return [{ type: 'message', text: 'Nice, thanks for sharing' }];
    case 'poll': {
      // Alex votes for the first option, so a poll between two people closes with a winner.
      const poll = room.polls?.find((item) => item.id === (last.body as { pollID: string }).pollID);
      return poll ? [{ type: 'vote', pollID: poll.id, option: 0 }, { type: 'message', text: `I voted for ${poll.options[0]}` }] : [];
    }
    case 'text':
      if (/^@ai\b/i.test(last.body.text)) return [];
      return [{ type: 'message', text: /\b(movies?|films?|showtimes?)\b/i.test(last.body.text) ? 'Yes! Can you find us a show?' : 'Sounds good to me' }];
    default: return [];
  }
}
