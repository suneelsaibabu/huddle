// Most likely, Two truths and a lie, and Whose song?: their rounds in the Games page, and the page to start one.
// The rules are in src/core/partyGames.ts; votes, lies and owners stay on Huddle's server until a round closes.
import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { app } from '../appModel.ts';
import { groupProblems } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { likelyIdeas, partyLengths, partyLimits, type LikelyRound, type PartyKind, type PartyRound, type SongRound, type TruthsRound } from '../core/partyGames.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export type Rounds = { rounds: PartyRound[]; gamesOff?: boolean; isAdmin: boolean };
export const partyGames: { kind: PartyKind; emoji: string; name: string; about: string; start: string }[] = [
  { kind: 'likely', emoji: '🗳️', name: 'Most likely', about: 'Ask who is most likely to do something. The group’s names are the answers, and nobody sees who voted for whom.', start: 'Ask the group' },
  { kind: 'truths', emoji: '🤥', name: 'Two truths and a lie', about: 'Write three things about you, one of them a lie. Right guesses get a point.', start: 'Write yours' },
  { kind: 'song', emoji: '🎵', name: 'Whose song?', about: 'Everyone adds a favourite song in secret. Then guess whose each one is. Right guesses get a point.', start: 'Start a round' },
];

export const partyProblem = (error: unknown) => {
  const code = (error as { code?: string }).code;
  if (code === 'games-off') return 'An admin turned games off in this group.';
  if (code === 'too-many-rounds') return 'You have 3 open rounds of this game. Wait for one to close.';
  return code && groupProblems[code] ? groupProblems[code] : 'Something went wrong. Try again.';
};
const left = (until: number, now: number) => {
  const minutes = Math.round((until - now) / 60_000);
  if (minutes < 60) return t('{count} min left', { count: Math.max(1, minutes) });
  if (minutes < 48 * 60) return t('{count} h left', { count: Math.round(minutes / 60) });
  return new Date(until).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
};

type Act = (work: () => Promise<Rounds>) => Promise<void>;

/** One round, whichever game it is. */
export function RoundCard({ one, id, now, act }: { one: PartyRound; id: string; now: number; act: Act }) {
  const play = (body: Record<string, unknown>) => { void Haptics.selectionAsync(); void act(() => app.aiServer!.playRound({ id, round: one.id, ...body })); };
  const who = one.isMine ? t('You') : one.by;
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      {one.kind === 'likely' ? <Likely one={one} play={play} /> : one.kind === 'truths' ? <Truths one={one} play={play} /> : <Song one={one} play={play} />}
      <T size={12} tone={color.muted}>{[t('Started by {name}', { name: who }), one.isDone ? t('Closed') : left(one.kind === 'song' && one.phase === 'adding' ? one.addUntil : one.closesAt, now)].join(' · ')}</T>
      {one.canRemove && <Button small label="Remove" icon="trash" finish="graphite" onPress={() => void act(() => app.aiServer!.removeRound(id, one.id))} />}
    </View>
  );
}

function Option({ label, detail, isPicked, isRight, disabled, onPress }: { label: string; detail?: string; isPicked?: boolean; isRight?: boolean; disabled?: boolean; onPress?: () => void }) {
  return (
    <Pressable role="button" aria-selected={isPicked} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.row, { padding: 12, gap: 10, borderRadius: 12, borderWidth: 1, borderColor: isRight ? '#30D158' : isPicked ? color.white : color.line, backgroundColor: pressed ? color.raised : isRight ? '#12301C' : color.panel }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold={isPicked || isRight} size={15}>{label}</T>
        {!!detail && <T size={12} tone={color.muted} numberOfLines={2}>{detail}</T>}
      </View>
      {isRight ? <Icon name="check" size={16} color="#30D158" /> : isPicked ? <T size={12} tone={color.soft}>{t('Your pick')}</T> : null}
    </Pressable>
  );
}

function Likely({ one, play }: { one: LikelyRound; play: (body: Record<string, unknown>) => void }) {
  const top = one.results?.[0]?.votes ?? 0;
  return (
    <>
      <T bold size={16}>{`🗳️ ${one.question}`}</T>
      {one.results ? (
        <View style={{ gap: 8 }}>
          {!one.results.length && <T size={14} tone={color.soft}>{t('Nobody voted.')}</T>}
          {one.results.map((row) => (
            <View key={row.code} style={{ gap: 4 }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}><T bold={row.votes === top} size={15}>{`${row.votes === top ? '👑 ' : ''}${row.name}`}</T><T size={14} tone={color.soft}>{row.votes}</T></View>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: color.line }}><View style={{ width: `${Math.round((row.votes / Math.max(1, one.voted)) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: color.white }} /></View>
            </View>
          ))}
          <T size={12} tone={color.muted}>{t('{count} of {all} voted. Nobody sees who voted for whom.', { count: one.voted, all: one.members })}</T>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {one.choices.map((choice) => <Option key={choice.code} label={choice.isMe ? t('Me') : choice.name} isPicked={one.myVote === choice.code} onPress={() => play({ vote: choice.code })} />)}
          <T size={12} tone={color.muted}>{t('{count} of {all} voted. Totals show when everyone has voted or it closes.', { count: one.voted, all: one.members })}</T>
        </View>
      )}
    </>
  );
}

function Truths({ one, play }: { one: TruthsRound; play: (body: Record<string, unknown>) => void }) {
  const gotIt = one.isDone && one.myGuess !== undefined && one.myGuess === one.lie;
  return (
    <>
      <T bold size={16}>{one.isMine ? t('🤥 Your two truths and a lie') : t('🤥 Which one is the lie?')}</T>
      <View style={{ gap: 8 }}>
        {one.lines.map((line, i) => (
          <Option key={i} label={line} disabled={one.isMine || one.isDone} isPicked={one.myGuess === i}
            isRight={one.lie === i && (one.isDone || one.isMine)} detail={one.lie === i && (one.isDone || one.isMine) ? t('The lie') : undefined}
            onPress={() => play({ guess: i })} />
        ))}
      </View>
      {one.isDone ? (
        <T size={13} tone={gotIt ? '#30D158' : color.soft}>{one.myGuess === undefined ? t('Right: {names}', { names: one.rightNames?.length ? one.rightNames.map((name) => (name === 'You' ? t('You') : name)).join(', ') : t('nobody') }) : gotIt ? t('You spotted the lie! +1 point') : t('Not this time')}</T>
      ) : <T size={12} tone={color.muted}>{one.isMine ? t('{count} guessed so far. Only you see the lie until it closes.', { count: one.guessed }) : t('{count} guessed so far. Tap the one you think is the lie.', { count: one.guessed })}</T>}
    </>
  );
}

function Song({ one, play }: { one: SongRound; play: (body: Record<string, unknown>) => void }) {
  const [title, setTitle] = useState(one.mySong?.title ?? '');
  const [link, setLink] = useState(one.mySong?.link ?? '');
  const [open, setOpen] = useState<string>();
  if (one.phase === 'adding') {
    return (
      <>
        <T bold size={16}>{t('🎵 Whose song? Add yours')}</T>
        <T size={13} tone={color.soft}>{t('{count} added so far. Nobody sees whose is whose until the end.', { count: one.added })}</T>
        <Field label="Song" placeholder={t('Song and singer')} value={title} onChangeText={setTitle} maxLength={partyLimits.song} />
        <Field label="Link (optional)" placeholder="https://" value={link} onChangeText={setLink} maxLength={partyLimits.link} autoCapitalize="none" keyboardType="url" />
        <Button small label={one.mySong ? 'Change my song' : 'Add my song'} icon="check" disabled={!title.trim()} onPress={() => play({ song: { title: title.trim(), ...(link.trim() && { link: link.trim() }) } })} />
      </>
    );
  }
  if (one.tooFew || !one.songs) return <><T bold size={16}>{t('🎵 Whose song?')}</T><T size={14} tone={color.soft}>{t('Not enough songs this time. It needs at least 3.')}</T></>;
  return (
    <>
      <T bold size={16}>{one.isDone ? t('🎵 Whose song? The answers') : t('🎵 Whose song? Guess each one')}</T>
      {one.songs.map((song) => (
        <View key={song.id} style={{ gap: 8, paddingTop: 4 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={15} style={{ flex: 1 }}>{song.title}</T>
            {!!song.link && <Pressable role="link" accessibilityLabel={t('Play')} hitSlop={8} onPress={() => void Linking.openURL(song.link!)}><Icon name="play" size={16} color={color.soft} /></Pressable>}
          </View>
          {one.isDone ? (
            <T size={13} tone={song.myGuess === song.owner?.code ? '#30D158' : color.soft}>{t('{name}’s song', { name: song.owner?.isMe ? t('You') : song.owner?.name ?? '' })}{song.myGuess ? ` · ${song.myGuess === song.owner?.code ? t('You got it! +1 point') : t('Not this time')}` : ''}</T>
          ) : song.isMine ? <T size={13} tone={color.muted}>{t('Your song')}</T> : open === song.id ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
              {one.choices!.filter((choice) => !choice.isMe).map((choice) => (
                <Pressable key={choice.code} role="button" aria-selected={song.myGuess === choice.code} onPress={() => { setOpen(undefined); play({ song: song.id, owner: choice.code }); }}
                  style={[{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: song.myGuess === choice.code ? color.white : color.line, backgroundColor: color.panel }]}>
                  <T size={14} bold={song.myGuess === choice.code}>{choice.name}</T>
                </Pressable>
              ))}
            </ScrollView>
          ) : <Button small label={song.myGuess ? t('Your guess: {name}', { name: one.choices!.find((choice) => choice.code === song.myGuess)?.name ?? '' }) : 'Guess whose'} finish="graphite" onPress={() => setOpen(song.id)} />}
        </View>
      ))}
    </>
  );
}

/** Start a round of Most likely, Two truths and a lie, or Whose song?. */
export function StartRound({ id, kind }: { id: string; kind: PartyKind }) {
  const game = partyGames.find((one) => one.kind === kind)!;
  const [question, setQuestion] = useState('');
  const [lines, setLines] = useState(['', '', '']);
  const [lie, setLie] = useState<number>();
  const [length, setLength] = useState<number>(partyLengths[1].ms);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const isReady = kind === 'likely' ? !!question.trim() : kind === 'truths' ? lines.every((one) => one.trim()) && lie !== undefined : true;
  const start = async () => {
    setSending(true);
    const at = Date.now();
    const body = kind === 'likely' ? { kind, question: question.trim(), closesAt: at + length }
      : kind === 'truths' ? { kind, lines: lines.map((one) => one.trim()), lie, closesAt: at + length }
      : { kind, addUntil: at + length, closesAt: at + 2 * length };
    try { await app.aiServer!.startRound({ id, ...body }); app.groupBack(); } catch (error) { setProblem(partyProblem(error)); }
    setSending(false);
  };
  return (
    <>
      <T size={14} tone={color.soft}>{t(game.about)}</T>
      {kind === 'likely' && (
        <>
          <T bold size={15}>{t('Ideas')}</T>
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
            {likelyIdeas.map((idea) => (
              <Pressable key={idea} role="button" onPress={() => setQuestion(t(idea))} style={({ pressed }) => [{ paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: color.line, backgroundColor: pressed ? color.raised : color.panel }]}>
                <T size={13}>{t(idea)}</T>
              </Pressable>
            ))}
          </View>
          <Field label="Question" placeholder={t('Who will get married first?')} value={question} onChangeText={setQuestion} maxLength={partyLimits.question} multiline />
        </>
      )}
      {kind === 'truths' && (
        <>
          {lines.map((one, i) => (
            <View key={i} style={{ gap: 6 }}>
              <Field label={t('Thing {count}', { count: i + 1 })} value={one} onChangeText={(text) => setLines(lines.map((old, j) => (j === i ? text : old)))} maxLength={partyLimits.line} />
              <Pressable role="radio" aria-checked={lie === i} onPress={() => setLie(i)} style={[styles.row, { gap: 8, alignSelf: 'flex-start', paddingVertical: 4 }]}>
                <View style={[styles.center, { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: lie === i ? color.white : color.muted }]}>{lie === i && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.white }} />}</View>
                <T size={13} tone={lie === i ? color.white : color.soft}>{t('This one is the lie')}</T>
              </Pressable>
            </View>
          ))}
          <T size={12} tone={color.muted}>{t('Only you see which one is the lie until it closes.')}</T>
        </>
      )}
      <T bold size={15}>{t(kind === 'song' ? 'Time to add songs' : 'Closes')}</T>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {partyLengths.map((one) => (
          <Pressable key={one.label} role="button" aria-selected={length === one.ms} onPress={() => setLength(one.ms)}
            style={[{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: length === one.ms ? color.white : color.line, backgroundColor: length === one.ms ? color.raised : color.panel }]}>
            <T size={14} bold={length === one.ms}>{t(one.label)}</T>
          </Pressable>
        ))}
      </View>
      {kind === 'song' && <T size={12} tone={color.muted}>{t('Guessing then stays open for the same time.')}</T>}
      <Button label={isSending ? 'Sending…' : game.start} disabled={isSending || !isReady} onPress={() => void start()} />
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      <T size={12} tone={color.muted}>{t('Everyone in the group sees your round and your name on it.')}</T>
    </>
  );
}
