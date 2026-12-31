// Community groups: real group chats on Huddle's server, for any topic. See server/groups.mjs.
import { fold } from './understand.ts';
import type { IconName } from '../ui/icons.tsx';

/** Each kind of group, with its icon and a few words on what it's for. The same list as the server's. */
export const groupKinds = [
  { kind: 'Travel companions', icon: 'car', about: 'Fly or travel with others, and help elders on the way' },
  { kind: 'Students', icon: 'doc', about: 'Classes, campus life, studying abroad' },
  { kind: 'Neighbors', icon: 'pin', about: 'Your street, building or part of town' },
  { kind: 'Jobs and referrals', icon: 'store', about: 'Openings, referrals and career tips' },
  { kind: 'Parents and family', icon: 'heart', about: 'Kids, schools and family life' },
  { kind: 'Seniors', icon: 'person', about: 'Friendship, help and company for elders' },
  { kind: 'Sports and fitness', icon: 'star', about: 'Teams, runs, gyms and games' },
  { kind: 'Hobbies', icon: 'smile', about: 'Books, crafts, gardening, games and more' },
  { kind: 'Faith and culture', icon: 'globe', about: 'Festivals, temples, churches, mosques, communities' },
  { kind: 'Language exchange', icon: 'chats', about: 'Practice a language with others' },
  { kind: 'Food and cooking', icon: 'food', about: 'Recipes, places to eat, home cooks' },
  { kind: 'Pets', icon: 'heart', about: 'Dogs, cats and other friends' },
  { kind: 'Health and support', icon: 'heart', about: 'Support and caring for each other' },
  { kind: 'Local events', icon: 'ticket', about: 'What’s happening near you' },
  { kind: 'Other', icon: 'together', about: 'Anything else' },
] as const satisfies readonly { kind: string; icon: IconName; about: string }[];
export type GroupKind = (typeof groupKinds)[number]['kind'];
export const kindNames = groupKinds.map((one) => one.kind) as GroupKind[];
export const iconOf = (kind: GroupKind): IconName => groupKinds.find((one) => one.kind === kind)?.icon ?? 'together';
export const isTravel = (kind: GroupKind) => kind === 'Travel companions';

/** A group as the server sends it. `members` is a count, or "new" for a small group seen from outside. */
export type Group = {
  id: string; name: string; kind: GroupKind; about: string; city?: string; picture?: string; isPublic: boolean; members: number | 'new';
  /** Only for members. */ isMember?: boolean; role?: 'admin' | 'member'; invite?: string; isMuted?: boolean; unread?: number; at?: number;
  last?: { text: string; name: string; at: number; /** My own last message's ticks. */ status?: MessageStatus };
  /** In a chat between two people: the other is in Huddle now, or when they last were. */ isOnline?: boolean; lastSeen?: number;
  /** A private chat between two members, such as about a trip. */ isDirect?: boolean;
  /** Message yourself: only you are in it. */ isSelf?: boolean;
  /** In a chat between two friends: the other person's hidden handle, to show them with your contact's name. */ withUsername?: string; /** The other person's own picture (JPEG, base64). */ photo?: string;
};
export type GroupMessage = {
  id: string; from: string; name: string; isMine: boolean; at: number; text?: string; picture?: string; isAdmin?: boolean;
  /** A shared document: its name and size. Opening it loads it. */ file?: { name: string; size: number };
  reply?: { id: string; name: string; text: string };
  /** A GIF from GIPHY. */ gif?: { url: string; width: number; height: number };
  /** A Prediction game question: the chat shows it as a card to guess on. */ prediction?: string;
  /** A voice note: how long, and its bars. The sound loads when played. */ voice?: { seconds: number; bars: number[] };
  isEdited?: boolean; isForwarded?: boolean; /** Unsent by the sender: shows "This message was deleted". */ isUnsent?: boolean;
  reactions?: { emoji: string; count: number; isMine?: boolean }[];
  /** Only on my own messages: one tick sent, two delivered, two blue read. */ status?: MessageStatus;
};
export type MessageStatus = 'sent' | 'delivered' | 'read';
export type GroupMember = { code: string; name: string; role: 'admin' | 'member'; isMe?: boolean; isBlocked?: boolean; photo?: string };
export const tripTags = ['Looking for a companion', 'Happy to help an elder', 'First trip'] as const;
export type TripTag = (typeof tripTags)[number];
export type GroupTrip = { id: string; day: string; from: string; to: string; flight?: string; text: string; tag: TripTag; name: string; member: string; isMine?: boolean };

/** Why something didn't work, by the server's code. */
export const groupProblems: Record<string, string> = {
  gone: 'This group isn’t here anymore, or the invite code is wrong.',
  full: 'This group is full: it has 1,000 members.',
  removed: 'An admin removed you from this group.',
  'name-taken': 'A public group with this name is already on Huddle. Join it, or pick another name.',
  'too-many': 'That’s the most for today. Try again tomorrow.',
  'too-fast': 'You’re sending a lot. Wait a minute, then send again.',
};

/** Finds groups in a list, however the words are typed. */
export function findIn(groups: Group[], search: string): Group[] {
  const asked = fold(search.trim());
  if (!asked) return groups;
  return groups.filter((group) => fold(`${group.name} ${group.kind} ${group.city ?? ''} ${group.about}`).includes(asked));
}

/** An invite code as typed: "g1a2b 3c4d" → "G1A2B3C4D". */
export const tidyInvite = (typed: string) => typed.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
export const inviteMessage = (group: Pick<Group, 'name' | 'invite'>) =>
  `Join my group “${group.name}” on Huddle. In Chats → Groups, tap Join with a code and type ${group.invite}.`;
