// Topics for the Status cards. Huddle's server fills them with real news that AI has summarized. Without a server they show samples.

export type Topic = { id: string; name: string; isOn: boolean };
/** `url` is the article a real summary came from. */
export type Story = { headline: string; source: string; summary?: string; url?: string; date?: string; /** The story's own preview picture, from its site. */ image?: string; /** Near the reader, from their country, or from the world. */ where?: 'near' | 'national' | 'world' };
/** Written at `at`. */
export type News = { at: number; stories: Story[]; /** Narrower parts of the topic AI suggested, for the card's filters. */ related?: string[] };
export type NewsCard = { note: string; figures?: { name: string; value: string; change: string }[]; stories: Story[] };

export const maxTopics = 10;
export const topicNameLength = 24;
export const defaultTopics: Topic[] = ['Health', 'Politics', 'Markets and news'].map((name) => ({ id: name, name, isOn: true }));
export const topicIdeas = ['Sports', 'Technology', 'Movies', 'Music', 'Food', 'Travel'];

/**
 * Narrower parts of the usual topics, for the filters under a card's title. Politics, health and technology are the same
 * everywhere; sports and markets follow the country, and a country not listed uses what AI suggests for it.
 */
const relatedTopics: [RegExp, string[] | Partial<Record<string, string[]>>][] = [
  [/health|medic/i, ['Medicine', 'Fitness', 'Nutrition', 'Mental health', 'Research']],
  [/politic|election|government/i, ['Elections', 'Policy', 'Courts', 'Economy', 'Immigration']],
  [/market|business|money|stock|econom/i, { US: ['Stocks', 'Economy', 'Companies', 'Crypto'], IN: ['Sensex & Nifty', 'Economy', 'Companies', 'Rupee'], GB: ['FTSE', 'Economy', 'Companies', 'Pound'], OTHER: ['Stocks', 'Economy', 'Companies', 'Crypto'] }],
  [/sport/i, { US: ['NFL', 'NBA', 'MLB', 'Soccer', 'College'], IN: ['Cricket', 'Football', 'Kabaddi', 'Hockey', 'Tennis'], GB: ['Football', 'Cricket', 'Rugby', 'Tennis', 'F1'], AU: ['Cricket', 'AFL', 'Rugby', 'Tennis', 'Football'], CA: ['NHL', 'NBA', 'CFL', 'Soccer', 'MLB'] }],
  [/tech/i, ['AI', 'Phones', 'Apps', 'Science']],
];
/** Where a card's few local stories are from. */
export type NewsPlace = { city: string; region?: string; country?: string; /** Typed by the person, not found from the phone. */ isPicked?: boolean };
export const placeLabel = (place?: NewsPlace) => (place ? [place.city, place.region].filter(Boolean).join(', ') : undefined);

export function relatedFor(topic: string, suggested?: string[], country?: string): string[] {
  const found = relatedTopics.find(([words]) => words.test(topic))?.[1];
  const listed = Array.isArray(found) ? found : found?.[country ?? ''];
  return listed ?? (suggested?.length ? suggested.slice(0, 5) : !Array.isArray(found) && found?.OTHER ? found.OTHER : []);
}

/** Politics shows every story from each of these sides, so no side stands alone. */
export const viewpoints = ['Left-leaning outlet', 'Center outlet', 'Right-leaning outlet'];

/** Trims names and drops blank or repeated topics. */
export function tidyTopics(topics: Topic[]): Topic[] {
  const seen = new Set<string>();
  return topics.map((topic) => ({ ...topic, name: topic.name.trim() })).filter(({ name }) => {
    const key = name.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, maxTopics);
}

export const isPolitics = (topic: string) => /politic|election|government|congress|senate|parliament/i.test(topic);

/** What to keep in mind about real news on a topic. */
export const cautionFor = (topic: string) => (isPolitics(topic) ? 'From outlets with different views.'
  : /market|stock|crypto|money/i.test(topic) ? 'General news, not financial advice.' : /health|medic/i.test(topic) ? 'General news, not medical advice.' : undefined);

export function cardFor(topic: string): NewsCard {
  const name = topic.toLowerCase();
  if (isPolitics(topic)) {
    return { note: 'One story, seen from three sides: city transit budget', stories: [
      { headline: 'Transit plan would widen access, supporters say', source: viewpoints[0] },
      { headline: 'Council sets a vote on the transit budget', source: viewpoints[1] },
      { headline: 'Transit plan would raise costs, critics say', source: viewpoints[2] },
    ] };
  }
  if (/market|stock/.test(name)) {
    return { note: 'Markets now and top headlines',
      figures: [
        { name: 'Large companies', value: '1,000.00', change: '+0.4%' },
        { name: 'Technology', value: '2,000.00', change: '−0.2%' },
        { name: 'Small companies', value: '500.00', change: '+0.1%' },
      ],
      stories: [
        { headline: 'Retailers report a steady holiday week', source: 'Sample Business' },
        { headline: 'Airports expect a busy weekend', source: 'Sample Wire' },
      ] };
  }
  if (/health/.test(name)) {
    return { note: 'Latest health news', stories: [
      { headline: 'Study looks at how short walks affect sleep', source: 'Sample Health Journal' },
      { headline: 'Clinics extend weekend hours for flu shots', source: 'Sample Daily' },
      { headline: 'What to know about reading nutrition labels', source: 'Sample Wire' },
    ] };
  }
  return { note: `Latest on ${topic}`, stories: [
    { headline: `${topic}: the biggest story today`, source: 'Sample Daily' },
    { headline: `${topic}: what people are talking about`, source: 'Sample Wire' },
    { headline: `${topic}: what to watch this week`, source: 'Sample Weekly' },
  ] };
}
