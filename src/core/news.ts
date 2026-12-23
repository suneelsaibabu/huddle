// Topics for the Status cards, and placeholder items for each. A real news source replaces `cardFor`.

export type Topic = { id: string; name: string; isOn: boolean };
export type Story = { headline: string; source: string };
export type NewsCard = { note: string; figures?: { name: string; value: string; change: string }[]; stories: Story[] };

export const maxTopics = 10;
export const topicNameLength = 24;
export const defaultTopics: Topic[] = ['Health', 'Politics', 'Markets and news'].map((name) => ({ id: name, name, isOn: true }));
export const topicIdeas = ['Sports', 'Technology', 'Movies', 'Music', 'Food', 'Travel'];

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

export function cardFor(topic: string): NewsCard {
  const name = topic.toLowerCase();
  if (/politic|election|government|congress|senate/.test(name)) {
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
