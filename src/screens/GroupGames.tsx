// Games in a group. The first is Prediction: anyone asks a question with 2–6 answers, everyone guesses before it closes,
// and the writer or an admin taps the right answer. Guesses stay hidden on the server until then. Right guesses are
// points on the group's weekly board, and last week's top player wears the crown, which they can post to Status.
// Each page swipes right to go back, like the other group pages.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { app, useApp, type GroupPage } from '../appModel.ts';
import { groupProblems } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { ideaTopics, predictionIdeas, predictionLengths, predictionLimits, type Prediction, type PredictionBoard } from '../core/predictions.ts';
import { Icon } from '../ui/icons.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import type { PartyKind } from '../core/partyGames.ts';
import { partyGames, partyProblem, RoundCard, type Rounds } from './PartyGames.tsx';
import { color } from '../ui/theme.ts';

const problemOf = (error: unknown) => {
  const code = (error as { code?: string }).code;
  if (code === 'games-off') return 'An admin turned games off in this group.';
  if (code === 'too-many') return 'You have 5 open questions. Answer one first.';
  return code && groupProblems[code] ? groupProblems[code] : error instanceof Error ? error.message : 'Something went wrong. Try again.';
};
const timeLeft = (closesAt: number, now: number) => {
  const minutes = Math.round((closesAt - now) / 60_000);
  if (minutes < 60) return t('Closes in {count} min', { count: Math.max(1, minutes) });
  if (minutes < 48 * 60) return t('Closes in {count} h', { count: Math.round(minutes / 60) });
  return t('Closes {day}', { day: new Date(closesAt).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' }) });
};
/** What a winner posts to Status with one tap, in the person's language. */
const crownPost = (group: string, points: number) => t('👑 This week’s Prediction champion in {group}, with {points}! Play Predictions with your friends on Huddle.', { group, points: points === 1 ? t('1 point') : t('{count} points', { count: points }) });
const rightPost = (question: string, answer: string) => t('🔮 I called it: “{question}” → {answer}. Play Predictions with your friends on Huddle.', { question, answer });

/** Games: the open questions, the answered ones, and this week's board. */
export function GroupGames({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  useApp();
  const [game, setGame] = useState<PredictionBoard>();
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [rounds, setRounds] = useState<Rounds>();
  const [tab, setTab] = useState<'predict' | PartyKind>('predict');
  const group = app.myGroups.find((one) => one.id === id);
  // Fresh every 15 seconds while open, so new guesses and answers show.
  useEffect(() => {
    const load = async () => {
      try { setGame(await app.aiServer!.predictions(id)); setProblem(undefined); } catch (error) { setProblem(problemOf(error)); }
      try { setRounds(await app.aiServer!.partyRounds(id)); } catch { /* shown again on the next load */ }
      setNow(Date.now());
    };
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [id]);
  const actRound = async (work: () => Promise<Rounds>) => {
    try { setRounds(await work()); setProblem(undefined); setGame(await app.aiServer!.predictions(id)); } catch (error) { setProblem(partyProblem(error)); }
  };
  const act = async (work: () => Promise<PredictionBoard>) => { try { setGame(await work()); setProblem(undefined); } catch (error) { setProblem(problemOf(error)); } };
  const share = (text: string) => { app.post(text, undefined, undefined, undefined, undefined, 'plum'); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setNote(t('Posted to your Status.')); };
  const open = (game?.questions ?? []).filter((one) => one.answer === undefined);
  const done = (game?.questions ?? []).filter((one) => one.answer !== undefined);
  return (
    <>
      {!game ? (problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave />) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
            {([['predict', '🔮', 'Predictions'], ...partyGames.map((one) => [one.kind, one.emoji, one.name])] as const).map(([kind, emoji, name]) => (
              <Pressable key={kind} role="tab" aria-selected={tab === kind} onPress={() => { void Haptics.selectionAsync(); setTab(kind as typeof tab); }}
                style={[{ paddingHorizontal: 14, minHeight: 38, justifyContent: 'center', borderRadius: 19, borderWidth: 1, borderColor: tab === kind ? color.white : color.line, backgroundColor: tab === kind ? color.raised : color.panel }]}>
                <T size={14} bold={tab === kind}>{`${emoji} ${t(name)}`}</T>
              </Pressable>
            ))}
          </ScrollView>
          {game.gamesOff ? (
            <View style={[styles.box, { padding: 14, gap: 8 }]}><T size={14} tone={color.soft}>{t('An admin turned games off in this group.')}</T></View>
          ) : tab === 'predict' ? <Button label="Ask a question" icon="plus" onPress={() => go({ name: 'predict', id })} />
            : <Button label={partyGames.find((one) => one.kind === tab)!.start} icon="plus" onPress={() => go({ name: 'party', id, kind: tab })} />}
          {!!game.lastCrown && (
            <View style={[styles.box, { padding: 14, gap: 8, borderColor: '#B8962E' }]}>
              <T bold size={16}>{`👑 ${game.lastCrown.isMe ? t('You') : game.lastCrown.name}`}</T>
              <T size={13} tone={color.muted}>{t('Last week’s champion, with {points}', { points: game.lastCrown.points === 1 ? t('1 point') : t('{count} points', { count: game.lastCrown.points }) })}</T>
              {game.lastCrown.isMe && <Button small label="Post to Status" icon="status" finish="graphite" onPress={() => share(crownPost(group?.name ?? '', game.lastCrown!.points))} />}
            </View>
          )}
          <Board rows={game.board} />
          {!!note && <T size={13} tone={color.soft} aria-live="polite">{note}</T>}
          {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
          {tab !== 'predict' && (() => {
            const mine = (rounds?.rounds ?? []).filter((one) => one.kind === tab);
            const game = partyGames.find((one) => one.kind === tab)!;
            return (
              <>
                {!mine.length && (
                  <View style={[styles.box, { padding: 16, gap: 8, alignItems: 'center' }]}>
                    <T size={26}>{game.emoji}</T>
                    <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t(game.about)}</T>
                  </View>
                )}
                {mine.map((one) => <RoundCard key={one.id} one={one} id={id} now={now} act={actRound} />)}
              </>
            );
          })()}
          {tab === 'predict' && <>
          {!!open.length && <T bold size={17}>{t('Open')}</T>}
          {open.map((one) => <Question key={one.id} one={one} now={now} act={act} id={id} />)}
          {!open.length && !game.gamesOff && (
            <View style={[styles.box, { padding: 16, gap: 8, alignItems: 'center' }]}>
              <T size={26}>🔮</T>
              <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t('No open questions. Ask one: who comes late, who wins the match, who tops the exam.')}</T>
            </View>
          )}
          {!!done.length && <T bold size={17}>{t('Answered')}</T>}
          {done.map((one) => <Question key={one.id} one={one} now={now} act={act} id={id} share={share} />)}
          </>}
          {game.isAdmin && (
            <Button small label={game.gamesOff ? 'Turn games on' : 'Turn games off'} finish="graphite" onPress={() => void act(() => app.aiServer!.setGroupGames(id, !game.gamesOff))} />
          )}
          <T size={12} tone={color.muted}>{t('Points start again every Monday. Admins can remove any question.')}</T>
        </>
      )}
    </>
  );
}

function Board({ rows }: { rows: PredictionBoard['board'] }) {
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <T bold size={16}>{t('This week')}</T>
      {!rows.length ? <T size={13} tone={color.muted}>{t('No points yet. A right guess is 1 point.')}</T> : rows.slice(0, 10).map((row, i) => (
        <View key={row.code} style={[styles.row, { gap: 10 }]}>
          <T bold size={15} style={{ width: 28 }}>{i === 0 ? '👑' : `${i + 1}`}</T>
          <T size={15} bold={row.isMe} style={{ flex: 1 }} numberOfLines={1}>{row.isMe ? t('You') : row.name}</T>
          <T bold size={15}>{row.points}</T>
        </View>
      ))}
    </View>
  );
}

function Question({ one, now, act, id, share }: { one: Prediction; now: number; act: (work: () => Promise<PredictionBoard>) => Promise<void>; id: string; share?: (text: string) => void }) {
  const [isAnswering, setAnswering] = useState(false);
  const isAnswered = one.answer !== undefined;
  const isOpen = !isAnswered && now < one.closesAt;
  const gotIt = isAnswered && one.myGuess === one.answer;
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <T bold size={16}>{one.question}</T>
      <T size={12} tone={color.muted}>{[one.isMine ? t('You asked') : t('{name} asked', { name: one.by }), isAnswered ? t('Answered') : isOpen ? timeLeft(one.closesAt, now) : t('Guessing closed'), t('{count} of {all} guessed', { count: one.guessed, all: one.members })].join(' · ')}</T>
      <View style={{ gap: 8 }}>
        {one.options.map((option, i) => {
          const isMine = one.myGuess === i;
          const isRight = one.answer === i;
          const picks = one.picks?.[i] ?? [];
          return (
            <Pressable key={option} role="button" aria-selected={isMine} disabled={!isOpen && !isAnswering}
              onPress={() => {
                void Haptics.selectionAsync();
                if (isAnswering) { setAnswering(false); void act(() => app.aiServer!.answerPrediction(id, one.id, i)); } else void act(() => app.aiServer!.guessPrediction(id, one.id, i));
              }}
              style={({ pressed }) => [styles.row, { padding: 12, gap: 10, borderRadius: 12, borderWidth: 1, borderColor: isRight ? '#30D158' : isMine ? color.white : color.line, backgroundColor: pressed ? color.raised : isRight ? '#12301C' : color.panel }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold={isMine || isRight} size={15}>{option}</T>
                {isAnswered && !!picks.length && <T size={12} tone={color.muted} numberOfLines={2}>{picks.map((name) => (name === 'You' ? t('You') : name)).join(', ')}</T>}
              </View>
              {isRight ? <Icon name="check" size={16} color="#30D158" /> : isMine ? <T size={12} tone={color.soft}>{t('Your guess')}</T> : null}
            </Pressable>
          );
        })}
      </View>
      {isAnswered && one.myGuess !== undefined && <T bold size={14} tone={gotIt ? '#30D158' : color.soft}>{gotIt ? t('You got it! +1 point') : t('Not this time')}</T>}
      {gotIt && share && <Button small label="Post to Status" icon="status" finish="graphite" onPress={() => share(rightPost(one.question, one.options[one.answer!]!))} />}
      {isAnswering && <T size={13} tone={color.soft}>{t('Tap the right answer. Everyone sees who got it right.')}</T>}
      {one.canAnswer && !isAnswering && <Button small label="Tell the answer" icon="check" onPress={() => setAnswering(true)} />}
      {isAnswering && <Button small label="Cancel" finish="graphite" onPress={() => setAnswering(false)} />}
      {one.canRemove && !isAnswering && <Button small label={one.isMine ? 'Remove my question' : 'Remove question'} icon="trash" finish="graphite" onPress={() => void act(() => app.aiServer!.removePrediction(id, one.id))} />}
    </View>
  );
}

/** Write a question: start from an idea or type one, add 2–6 answers, and pick when guessing closes. */
export function AskPrediction({ id }: { id: string }) {
  const [topic, setTopic] = useState<string>(ideaTopics[0]!);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [length, setLength] = useState<number>(predictionLengths[1].ms);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const filled = options.map((one) => one.trim()).filter(Boolean);
  const pick = (idea: (typeof predictionIdeas)[number]) => {
    setQuestion(t(idea.question));
    setOptions(idea.options.length ? idea.options.map((one) => t(one)) : ['', '']);
  };
  const ask = async () => {
    setSending(true);
    try { await app.aiServer!.askPrediction({ id, question: question.trim(), options: filled, closesAt: Date.now() + length }); app.groupBack(); } catch (error) { setProblem(problemOf(error)); }
    setSending(false);
  };
  return (
    <>
      <T bold size={15}>{t('Ideas')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        {ideaTopics.map((one) => (
          <Pressable key={one} role="button" aria-selected={topic === one} onPress={() => setTopic(one)}
            style={[{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: topic === one ? color.white : color.line, backgroundColor: topic === one ? color.raised : color.panel }]}>
            <T size={14} bold={topic === one}>{t(one)}</T>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ gap: 8 }}>
        {predictionIdeas.filter((idea) => idea.topic === topic).map((idea) => (
          <Pressable key={idea.question} role="button" onPress={() => pick(idea)} style={({ pressed }) => [styles.box, { padding: 12 }, pressed && { backgroundColor: color.raised }]}>
            <T size={14}>{t(idea.question)}</T>
          </Pressable>
        ))}
      </View>
      <Field label="Question" placeholder={t('Such as Who will come late to the party?')} value={question} onChangeText={setQuestion} maxLength={predictionLimits.question} multiline />
      <T bold size={15}>{t('Answers')}</T>
      {options.map((one, i) => (
        <View key={i} style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}><Field label={t('Answer {count}', { count: i + 1 })} value={one} onChangeText={(text) => setOptions(options.map((old, j) => (j === i ? text : old)))} maxLength={predictionLimits.option} /></View>
          {options.length > 2 && <Pressable role="button" accessibilityLabel={t('Remove answer')} hitSlop={10} onPress={() => setOptions(options.filter((_, j) => j !== i))}><Icon name="close" size={16} color={color.muted} /></Pressable>}
        </View>
      ))}
      {options.length < predictionLimits.options && <Button small label="Add an answer" icon="plus" finish="graphite" onPress={() => setOptions([...options, ''])} />}
      <T bold size={15}>{t('Guessing closes')}</T>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {predictionLengths.map((one) => (
          <Pressable key={one.label} role="button" aria-selected={length === one.ms} onPress={() => setLength(one.ms)}
            style={[{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: length === one.ms ? color.white : color.line, backgroundColor: length === one.ms ? color.raised : color.panel }]}>
            <T size={14} bold={length === one.ms}>{t(one.label)}</T>
          </Pressable>
        ))}
      </View>
      <Button label={isSending ? 'Sending…' : 'Ask the group'} disabled={isSending || !question.trim() || filled.length < 2} onPress={() => void ask()} />
      {!question.trim() || filled.length >= 2 ? null : <T size={13} tone={color.muted}>{t('Add at least 2 answers.')}</T>}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      <T size={12} tone={color.muted}>{t('Everyone in the group sees your question and your name on it.')}</T>
    </>
  );
}

// One fetch of a group's game serves every prediction card in its chat at once, and stays fresh for 15 seconds.
const boards = new Map<string, { at: number; board: Promise<PredictionBoard> }>();
function boardOf(id: string, isFresh = false) {
  const kept = boards.get(id);
  if (kept && !isFresh && Date.now() - kept.at < 15_000) return kept.board;
  const board = app.aiServer!.predictions(id);
  boards.set(id, { at: Date.now(), board });
  board.catch(() => boards.delete(id));
  return board;
}

// Each answer gets its own bright colour and letter, so the card reads like a game at a glance.
const funColors = ['#FF5C8A', '#FFB020', '#22C55E', '#38BDF8', '#A78BFA', '#F472B6'];

/** Keeps a fresh board for the chat's other cards; gives the time now. */
function keepBoard(id: string, board: PredictionBoard) { const at = Date.now(); boards.set(id, { at, board: Promise.resolve(board) }); return at; }

/** A Prediction question posted in a chat, as a bright game card: "Prediction for today", tap an answer to guess. */
export function PredictionCard({ chatID, questionID }: { chatID: string; questionID: string }) {
  const [one, setOne] = useState<Prediction | null>();
  const [now, setNow] = useState(() => Date.now());
  const [isAnswering, setAnswering] = useState(false);
  useEffect(() => {
    let isDone = false;
    const load = () => void boardOf(chatID).then((board) => { if (!isDone) { setOne(board.questions.find((item) => item.id === questionID) ?? null); setNow(Date.now()); } }).catch(() => { if (!isDone) setOne(null); });
    load();
    const every = setInterval(load, 20_000);
    return () => { isDone = true; clearInterval(every); };
  }, [chatID, questionID]);
  const act = async (work: () => Promise<PredictionBoard>) => {
    try {
      const board = await work();
      setOne(board.questions.find((item) => item.id === questionID) ?? null);
      setNow(keepBoard(chatID, board));
    } catch { /* the card stays as it was */ }
  };
  const isAnswered = !!one && one.answer !== undefined;
  const isOpen = !!one && !isAnswered && now < one.closesAt;
  const gotIt = isAnswered && one!.myGuess === one!.answer;
  const status = !one ? '' : isAnswered ? t('Answer is out!') : isOpen ? `⏳ ${timeLeft(one.closesAt, now)}` : t('Guessing closed');
  const hint = !one ? '' : isAnswering ? t('Tap the right answer. Everyone sees who got it right.')
    : isAnswered ? (one.myGuess === undefined ? t('You didn’t play this one.') : '')
    : isOpen ? (one.myGuess === undefined ? t('Tap your guess 👇 Picks stay secret until the answer is out.') : t('Locked in! You can change it until guessing closes.'))
    : t('Waiting for {name} to tell the answer.', { name: one.isMine ? t('you') : one.by });
  return (
    <View style={{ width: 270, borderRadius: 18, overflow: 'hidden', backgroundColor: '#17121F', borderWidth: 1, borderColor: '#A78BFA55' }}>
      <View style={[styles.row, { gap: 8, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#7C3AED' }]}>
        <T size={18}>🔮</T>
        <T bold size={14} style={{ flex: 1 }}>{t('Prediction for today')}</T>
        {!!status && <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#00000040' }}><T bold size={11}>{status}</T></View>}
      </View>
      <View style={{ padding: 12, gap: 10 }}>
        {one === undefined ? <AIWave size={4} /> : one === null ? <T size={13} tone={color.muted}>{t('This question was removed.')}</T> : (
          <>
            <T bold size={18} style={{ lineHeight: 24 }}>{one.question}</T>
            {!!hint && <T size={12} tone="#D8CCFF">{hint}</T>}
            <View style={{ gap: 7 }}>
              {one.options.map((option, i) => {
                const tint = funColors[i % funColors.length]!;
                const isMine = one.myGuess === i;
                const isRight = one.answer === i;
                const isLit = isAnswered ? isRight : isMine;
                const picks = one.picks?.[i] ?? [];
                return (
                  <Pressable key={option} role="button" aria-selected={isMine} disabled={!isOpen && !isAnswering}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      if (isAnswering) { setAnswering(false); void act(() => app.aiServer!.answerPrediction(chatID, one.id, i)); } else void act(() => app.aiServer!.guessPrediction(chatID, one.id, i));
                    }}
                    style={({ pressed }) => [styles.row, { gap: 10, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1.5, borderColor: tint,
                      backgroundColor: isLit ? tint : pressed ? `${tint}33` : `${tint}1A`, opacity: isAnswered && !isRight && !isMine ? 0.55 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
                    <View style={[styles.center, { width: 26, height: 26, borderRadius: 13, backgroundColor: isLit ? '#FFFFFF' : tint }]}>
                      <T bold size={13} tone={isLit ? tint : '#FFFFFF'}>{isRight ? '🏆' : String.fromCharCode(65 + i)}</T>
                    </View>
                    <View style={{ flex: 1, gap: 1 }}>
                      <T bold size={15} tone="#FFFFFF">{option}</T>
                      {isAnswered && !!picks.length && <T size={11} tone="#FFFFFFCC" numberOfLines={2}>{picks.map((name) => (name === 'You' ? t('You') : name)).join(', ')}</T>}
                    </View>
                    {isMine && <T bold size={11} tone="#FFFFFF">{isAnswered ? (isRight ? '✓' : t('You')) : `✓ ${t('Mine')}`}</T>}
                  </Pressable>
                );
              })}
            </View>
            {isAnswered && one.myGuess !== undefined && (
              <View style={[styles.center, { paddingVertical: 8, borderRadius: 12, backgroundColor: gotIt ? '#14532D' : '#3B2A4A' }]}>
                <T bold size={15}>{gotIt ? t('You got it! +1 point 🎉') : t('Not this time 😅')}</T>
              </View>
            )}
            <T size={12} tone="#B9A9E6">{`👥 ${t('{count} of {all} played', { count: one.guessed, all: one.members })} · ${one.isMine ? t('You asked') : t('{name} asked', { name: one.by })}`}</T>
            {one.canAnswer && !isAnswering && !isOpen && <Button small label="Tell the answer" icon="check" onPress={() => setAnswering(true)} />}
            {one.canAnswer && !isAnswering && isOpen && <PlainLink label="Tell the answer now" onPress={() => setAnswering(true)} />}
            {isAnswering && <PlainLink label="Cancel" onPress={() => setAnswering(false)} />}
          </>
        )}
      </View>
    </View>
  );
}

const PlainLink = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable role="button" hitSlop={8} onPress={onPress}><T bold size={13} tone="#C9B8FF">{t(label)}</T></Pressable>
);
