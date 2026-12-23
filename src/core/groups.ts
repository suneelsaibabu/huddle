// Community groups: the samples, the ones made on this phone, and how to find them.
import { cityNamed, isSameGroupName, tidyGroupName } from './groupName.ts';
import { fold } from './understand.ts';

export const groupKinds = ['Travel routes', 'Students abroad', 'Neighborhood', 'Jobs and referrals', 'Parents', 'Sports and hobbies'] as const;
export type GroupKind = (typeof groupKinds)[number];
export type Group = { id: string; kind: GroupKind; name: string; members: number; isPublic: boolean; /** Made on this phone. */ isMine?: boolean };

const sample = (id: string, kind: GroupKind, name: string, members: number, isPublic = true): Group => ({ id, kind, name, members, isPublic });
export const sampleGroups: Group[] = [
  sample('hyd-dfw', 'Travel routes', 'Hyderabad → Dallas', 2340), sample('hyd-ord', 'Travel routes', 'Hyderabad → Chicago', 1915),
  sample('hyd-lax', 'Travel routes', 'Hyderabad → Los Angeles', 1402), sample('hyd-jfk', 'Travel routes', 'Hyderabad → New York', 2088),
  sample('ms-tx', 'Students abroad', 'Fall 2027 MS students, Texas', 860), sample('f1', 'Students abroad', 'F-1 visa questions', 3410),
  sample('irving', 'Neighborhood', 'Irving neighbors', 1120, false), sample('plano', 'Neighborhood', 'Plano weekend markets', 410),
  sample('dfw-tech', 'Jobs and referrals', 'Dallas tech referrals', 4250), sample('nurses', 'Jobs and referrals', 'Nurses moving to the US', 1030),
  sample('new-parents', 'Parents', 'New parents in Dallas', 980, false), sample('visiting', 'Parents', 'Parents visiting from India', 1540),
  sample('cricket', 'Sports and hobbies', 'Weekend cricket, DFW', 760), sample('runners', 'Sports and hobbies', 'Morning runners, Irving', 390),
];

export const samplePosts: Record<GroupKind, { name: string; text: string }[]> = {
  'Travel routes': [],
  'Students abroad': [
    { name: 'Priya N.', text: 'Anyone flying out for the fall term? Happy to share tips on housing near campus.' },
    { name: 'Kiran T.', text: 'Visa interview went well! Ask me anything about the paperwork.' },
  ],
  Neighborhood: [
    { name: 'Dev M.', text: 'Lost a gray cat near the park this morning. Please message me if you see her.' },
    { name: 'Asha L.', text: 'Free moving boxes on Saturday, just ask.' },
  ],
  'Jobs and referrals': [
    { name: 'Sam W.', text: 'My team is hiring two designers. Send me a note with your portfolio.' },
    { name: 'Ritu G.', text: 'Tips for a first US job interview, from someone who just did it.' },
  ],
  Parents: [
    { name: 'Neha V.', text: 'Good pediatric clinics near downtown? Our baby just turned one.' },
    { name: 'Raj S.', text: 'Parents arriving next month. Which phone plan worked for yours?' },
  ],
  'Sports and hobbies': [
    { name: 'Omar F.', text: 'Need two more players for Sunday morning. All levels welcome.' },
    { name: 'Jen K.', text: 'Easy 5K loop tomorrow at 6:30. Join us!' },
  ],
};

export const tripTags = ['Looking for a companion', 'Happy to help an elder', 'First trip'] as const;
export type TripTag = (typeof tripTags)[number];
/** `day` counts from the first day shown, a week from now. */
export type GroupTrip = { id: string; day: number; name: string; isVerified: boolean; flight: string; text: string; tag: TripTag; isMine?: boolean };
export const sampleFlight = 'BF 902';
export const sampleTrips: GroupTrip[] = [
  { id: 'r', day: 0, name: 'Ravi K.', isVerified: true, flight: 'BF 902', text: 'Flying alone on this flight. Happy to sit near someone traveling with a parent.', tag: 'Happy to help an elder' },
  { id: 'm', day: 0, name: 'Meera S.', isVerified: true, flight: 'BF 906', text: 'My parents fly this day, their first trip to the US. Looking for a kind companion.', tag: 'Looking for a companion' },
  { id: 'a', day: 1, name: 'Arjun P.', isVerified: false, flight: 'BF 902', text: 'Student, first time flying abroad. Anyone on this flight?', tag: 'First trip' },
  { id: 'l', day: 2, name: 'Lakshmi R.', isVerified: true, flight: 'BF 902', text: 'Traveling with my mother. Would love another family on board.', tag: 'Looking for a companion' },
];

const airports: Record<string, string> = {
  Hyderabad: 'HYD', Delhi: 'DEL', Mumbai: 'BOM', Bengaluru: 'BLR', Chennai: 'MAA', Kolkata: 'CCU', Dallas: 'DFW', Chicago: 'ORD', 'Los Angeles': 'LAX', 'New York': 'JFK',
  'San Francisco': 'SFO', Seattle: 'SEA', Boston: 'BOS', Atlanta: 'ATL', Houston: 'IAH', Austin: 'AUS', Toronto: 'YYZ', London: 'LHR', Dubai: 'DXB', Singapore: 'SIN',
};
/** "HYD → DFW" when every airport is known, or else the cities. */
export function routeCodes(name: string): string {
  const stops = name.split(' · ')[0].split(' → ');
  return stops.every((stop) => airports[stop]) ? stops.map((stop) => airports[stop]).join(' → ') : stops.join(' → ');
}

export const isRoute = (name: string) => name.includes(' → ');
export const sameGroup = (groups: Group[], name: string) => groups.find((group) => isSameGroupName(group.name, name));

/** Finds groups however the words are typed: "hyd to chicgo" finds "Hyderabad → Chicago". */
export function findGroups(groups: Group[], search: string, translate: (text: string) => string = (text) => text): Group[] {
  const asked = [search.trim(), tidyGroupName(search), cityNamed(search) ?? ''].map(fold).filter(Boolean);
  return groups.filter((group) => {
    const text = fold([group.name, group.kind, translate(group.kind)].join(' | '));
    return asked.some((item) => text.includes(item));
  });
}

/** Groups in the order of their names, so the same start or topic sits together. */
export const inOrder = (groups: Group[]) => [...groups].sort((a, b) => a.name.localeCompare(b.name));
