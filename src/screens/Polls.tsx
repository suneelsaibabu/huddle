// Making a poll in a chat, with options AI can suggest, and the poll card everyone votes on.
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { t } from '../core/language.ts';
import { counts, isClosed, movieIn, pollLengths, pollLimits, winner, type Poll } from '../core/polls.ts';
import { makeID } from '../core/room.ts';
import { searchMovies } from '../core/catalog.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

export function NewPoll({ session, close }: { session: ChatSession; close: () => void }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [length, setLength] = useState(2);
  const [isSuggesting, setSuggesting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const filled = options.map((option) => option.trim()).filter(Boolean);
  const canSend = !!question.trim() && filled.length >= 2;
  const suggest = async () => {
    setSuggesting(true);
    setProblem(undefined);
    const found = await session.suggestPollOptions(question);
    setSuggesting(false);
    if (found.length >= 2) setOptions(found);
    else setProblem('AI couldn’t think of options. Type your own.');
  };
  const send = () => {
    void session.perform({ type: 'openPoll', poll: { id: makeID(), question: question.trim(), options: filled, closesAt: Date.now() + pollLengths[length]!.ms } });
    close();
  };
  return (
    <Sheet title={t('New poll')} close={close}>
      <Field label="Question" placeholder={t('Such as which movie on Friday?')} value={question} maxLength={pollLimits.question} onChangeText={setQuestion} />
      <Button small label={isSuggesting ? 'Thinking…' : 'Suggest options with AI'} icon="sparkle" finish="graphite" disabled={!question.trim() || isSuggesting} onPress={() => void suggest()} />
      {options.map((option, i) => (
        <View key={i} style={styles.row}>
          <Field label={t('Option {number}', { number: i + 1 })} value={option} maxLength={pollLimits.option} onChangeText={(text) => setOptions(options.map((item, j) => (j === i ? text : item)))} style={{ flex: 1 }} />
          {options.length > 2 && (
            <Pressable role="button" accessibilityLabel={t('Remove option {number}', { number: i + 1 })} hitSlop={8} onPress={() => setOptions(options.filter((_, j) => j !== i))}>
              <Icon name="close" size={16} color={color.muted} />
            </Pressable>
          )}
        </View>
      ))}
      {options.length < pollLimits.options && <PlainButton icon="plus" label="Add an option" onPress={() => setOptions([...options, ''])} />}
      <T bold size={13} tone={color.muted}>{t('Voting ends')}</T>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        {pollLengths.map((item, i) => (
          <Pressable key={item.label} role="radio" aria-checked={i === length} onPress={() => setLength(i)} style={[styles.chip, i === length && { borderColor: color.bright, backgroundColor: color.field }]}>
            <T bold size={13}>{t(item.label)}</T>
          </Pressable>
        ))}
      </View>
      {problem && <T size={13} tone={color.soft}>{t(problem)}</T>}
      <Button label="Send poll" disabled={!canSend} onPress={send} />
    </Sheet>
  );
}

/** Everyone in the chat votes, and can change their vote until it closes. A movie that wins can be booked right here. */
export function PollCard({ session, poll }: { session: ChatSession; poll: Poll }) {
  const now = Date.now();
  const closed = isClosed(poll, now, session.room.participants.length);
  const tally = counts(poll);
  const total = tally.reduce((sum, count) => sum + count, 0);
  const mine = poll.votes[session.me];
  const won = closed ? winner(poll) : undefined;
  const movie = won !== undefined ? movieIn(poll.options[won]!) : undefined;
  return (
    <View style={{ gap: 8, minWidth: 230 }}>
      <View style={[styles.row, { gap: 6 }]}><Icon name="poll" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Poll')}</T></View>
      <T bold size={16}>{poll.question}</T>
      {poll.options.map((option, i) => {
        const share = total ? tally[i]! / total : 0;
        return (
          <Pressable key={i} role="radio" aria-checked={mine === i} disabled={closed} onPress={() => void session.perform({ type: 'vote', pollID: poll.id, option: i })}
            style={{ borderRadius: 12, borderWidth: 1, borderColor: mine === i ? color.pollMine : color.lineStrong, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${Math.round(share * 100)}%`, backgroundColor: mine === i ? color.pollMine : won === i || (total > 0 && tally[i] === Math.max(...tally)) ? color.pollLead : color.pollBar }} />
            <View style={[styles.row, { padding: 10, gap: 8 }]}>
              <T bold={mine === i || won === i} size={14} style={{ flex: 1 }}>{won === i ? `🏆 ${option}` : option}</T>
              <T size={13} tone={color.muted}>{tally[i]}</T>
            </View>
          </Pressable>
        );
      })}
      <T size={12} tone={color.muted}>
        {closed ? (won !== undefined ? t('Closed · {option} won', { option: poll.options[won]! }) : t('Closed · no votes'))
          : t('{count} voted · ends {time}', { count: total, time: new Date(poll.closesAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) })}
      </T>
      {movie && <Button small label="Book seats" icon="ticket" onPress={() => session.openCard(movie, searchMovies(poll.question).day)} />}
    </View>
  );
}
