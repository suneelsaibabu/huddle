// AI for the "About you" line on a dating profile: writes one from a few interests and a tone, or changes the one
// typed. It uses only what the person gave, never makes up a job, city, age or looks, and fits in 150 characters.
import { fitStatus } from './aiChat.ts';
import { datingBioLength, datingProblem, type DatingProfile } from './dating.ts';

export const bioInterests = ['Movies', 'Music', 'Travel', 'Food', 'Fitness', 'Cricket', 'Books', 'Gaming', 'Pets', 'Dancing', 'Nature', 'Cooking'] as const;
export const bioTones = ['Friendly', 'Funny', 'Simple'] as const;
export const bioChanges = ['Fix spelling', 'Make it better', 'Shorter', 'Funnier', 'Add emoji'] as const;
export const bioInterestLimit = 3;

export type BioAsk = { kind: 'write'; interests: string[]; tone: string } | { kind: 'change'; change: string; text: string };

const howTo: Record<string, string> = {
  'Fix spelling': 'correct only its spelling, grammar and punctuation, keeping their own words, tone, emoji and length',
  'Make it better': 'make it read more naturally and warmly, keeping every fact the same',
  Shorter: 'make it shorter, keeping what matters most',
  Funnier: 'make it a little funnier and playful, keeping every fact the same',
  'Add emoji': 'add one to three fitting emoji, keeping the words',
};

/** What AI is asked: in the person's language, first person, at most 150 characters, with nothing made up. */
export function bioAsk(ask: BioAsk, language: string) {
  const rules = `Write in ${language}, first person, at most 120 characters (it must fit in ${datingBioLength}). Don't make up any job, city, age, height, looks or plans. `
    + 'No phone numbers, links, usernames, other apps, money or anything sexual. Reply with only the bio, no quotes.';
  if (ask.kind === 'write') {
    const interests = ask.interests.filter((one) => (bioInterests as readonly string[]).includes(one)).slice(0, 3);
    const tone = (bioTones as readonly string[]).includes(ask.tone) ? ask.tone.toLowerCase() : 'friendly';
    return `Write a short, ${tone} "about me" line for a Find a friend profile, where people meet new friends on video. ${interests.length ? `They like: ${interests.join(', ')}. Use only these.` : 'Keep it general.'} ${rules}`;
  }
  return `Here is the "about me" line from someone's Find a friend profile. ${howTo[ask.change] ?? howTo['Make it better']}. Keep its language unless it's mixed. ${rules}\n\n<bio>\n${ask.text.slice(0, 500)}\n</bio>`;
}

/** AI's answer as a bio: unwrapped, cut to fit, and only if it passes the same checks as the profile itself. */
export function bioFrom(answer: string) {
  const text = fitStatus(answer.trim().replace(/^<bio>\s*|\s*<\/bio>$/g, '').replace(/^["“]|["”]$/g, '').trim(), datingBioLength);
  const check: DatingProfile = { name: 'A', age: 25, gender: 'f', want: 'all', ageMin: 18, ageMax: 40, scope: 'world', bio: text, photos: ['photo-check'] };
  return text && !datingProblem(check) ? text : undefined;
}
