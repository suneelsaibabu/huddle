// Business pages people can find in the Businesses tab: what a business publishes on Huddle's server, and its chats with
// customers. The server checks each page before it shows (see server/pages.mjs).
import type { BusinessKind } from './business.ts';
import type { BookingForm } from './bookingForm.ts';
import type { Listing } from './listing.ts';
import type { PageLinks } from './pageLinks.ts';
import type { SeatPlan } from './seatPlans.ts';
import type { Showing } from './showings.ts';

export type PagePlace = { id: string; name: string; address: string; hours: string; at?: { lat: number; lon: number } };
/** A published page as the server gives it. `status`, `reason` and `isClosed` come only to its own business. */
export type PublicPage = {
  id: string; name: string; kind: BusinessKind; about: string; history: string; links: PageLinks; locations: PagePlace[];
  logo?: string; offer?: { percent: number; note: string }; bookingForm?: BookingForm; isBrand?: boolean;
  /** A cinema's screens, a bus company's buses or a venue's halls, and what's booked on them. */ seatPlans?: SeatPlan[]; showings?: Showing[];
  /** The business's website names it. */ checked?: 'website';
  /** How many follow, from 20, rounded to tens; its own business sees "under 10" for few. */ followers?: number | 'under 10';
  isFollowing: boolean; isMine?: boolean; km?: number;
  status?: 'live' | 'rejected'; reason?: string; isClosed?: boolean;
};
/** `by`: the name of who answered for the business. */
export type PageMessage = { id: string; from: 'customer' | 'business'; text: string; at: number; kind?: 'booking' | 'confirmed' | 'post'; by?: string };
/** A business's post to its followers. `seen` is a count of followers, shown only from 20. */
export type FollowerPost = { id: string; text: string; picture?: string; at: number; by: string; isScheduled?: boolean; seen: number | 'under 20' };
/** A post in a follower's Updates. */
export type Update = { id: string; page: string; name: string; logo?: string; text: string; picture?: string; at: number };
/** A customer's chat with a business, in their Chats list. */
export type MyPageChat = { id: string; name: string; checked?: boolean; kind: BusinessKind; logo?: string; last: string; lastFrom: PageMessage['from']; at: number; unread: number };
/** `agent`: who has it; `line`: its place in line while no one does. */
export type InboxChat = { id: string; name: string; last: string; at: number; unread: number; agent?: string; isMine?: boolean; isClosed?: boolean; line?: number; waitingMs?: number };
export type TeamRole = 'owner' | 'manager' | 'agent';
export type TeamStatus = 'available' | 'busy' | 'away';
/** `today`: customers answered, replies, and the average wait for a first answer. */
export type TeamMember = { code: string; name: string; role: TeamRole; status: TeamStatus; most: number; open: number; isWaiting?: boolean; isMe?: boolean; today?: { chats: number; replies: number; waitMs?: number } };
export type Inbox = { chats: InboxChat[]; team: TeamMember[]; business: string; role: TeamRole; hasSeats?: boolean };
/** How a phone speaks for a business: its owner by the business's key, or staff by its page. */
export type Who = { key: string } | { page: string };
/** "How your business is doing", for the owner and managers. Views and follows under 10 come as "under 10". */
export type BusinessStats = {
  days: number; followers: number | string; busiest?: string;
  total: { views: number | string; follows: number | string; unfollows: number | string; chats: number; bookings: number; confirmed: number; seats: number; tickets: number };
  daily: { date: string; views: number | string; chats: number; bookings: number }[];
  team: { name: string; role: string; chats: number; replies: number; waitMs?: number }[];
  posts: { text: string; at: number; seen: number | string }[];
};
/** A business this person works for, or asked to. */
export type WorkPlace = { page: string; business: string; logo?: string; role: TeamRole; status: TeamStatus; name: string; isWaiting?: boolean };
/** Seats for one time of a showing, for the business: who holds or booked each, and their chat. */
export type SeatBookingTime = { show: string; from?: string; to?: string; time: string; at: number; plan?: string; seatsInAll: number; seats: { seat: string; tickets?: number; status: 'held' | 'booked'; chat: string; name: string }[] };
/** A seat, or for a show without a seat map, a number of tickets. */
export type ChatSeat = { time: string; seat?: string; tickets?: number; status: 'held' | 'booked' };
export type CustomerChat = { messages: PageMessage[]; line?: number; agent?: string };

const hourText = (hour: number) => {
  const whole = Math.floor(hour) % 24;
  const minutes = Math.round((hour % 1) * 60);
  return `${whole % 12 || 12}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}${whole < 12 ? 'am' : 'pm'}`;
};
/** A location's hours as words, such as 9am-7pm, or Open 24 hours. */
export const hoursWords = ([from, to]: [number, number]) => (from === 0 && to >= 24 ? 'Open 24 hours' : `${hourText(from)}-${hourText(to)}`);

/** What a business publishes: only what customers see on its page. */
export function pageBody(listing: Listing, key: string, logo?: string) {
  return {
    key, name: listing.name, kind: listing.kind, about: listing.about, history: listing.history ?? '',
    links: { ...listing.links, ...(listing.website && { website: listing.website }) },
    locations: listing.locations.map((place) => ({
      id: place.id, name: place.name, address: place.address, hours: hoursWords(place.hours),
      ...(place.at && { at: { lat: place.at.latitude, lon: place.at.longitude } }),
    })),
    ...(logo && { logo }), ...(listing.huddleOffer && { offer: listing.huddleOffer }), ...(listing.bookingForm && { bookingForm: listing.bookingForm }),
    ...(listing.isBrand && { isBrand: true }),
    ...(listing.seatPlans?.length && { seatPlans: listing.seatPlans }), ...(listing.showings?.length && { showings: listing.showings }),
  };
}
