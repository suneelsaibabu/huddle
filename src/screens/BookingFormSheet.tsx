// What a customer fills in to book: how many people, the day, and the business's own questions, with the total so far.
// Nothing is booked until they confirm. A business may send customers to its own site instead, or offer both.
import { offerCents, type HuddleOffer } from '../core/listing.ts';
import { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { answerLines, answersCents, answersProblem, formLimits, pricedLines, startAnswers, type Answers, type BookingField, type BookingForm } from '../core/bookingForm.ts';
import { dollars } from '../core/bookings.ts';
import { localeOf, t } from '../core/language.ts';
import { app } from '../appModel.ts';
import { Button, Metal, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

/** The next week, for picking the day. */
const dayName = (offset: number) => {
  if (offset === 0) return t('Today');
  if (offset === 1) return t('Tomorrow');
  const day = new Date(); day.setDate(day.getDate() + offset);
  return day.toLocaleDateString(localeOf(app.language), { weekday: 'short', day: 'numeric' });
};

export function BookingFormSheet({ form, businessName, close, book, preview, offer, asks }: {
  /** The business confirms each booking first, such as a small hotel. */ asks?: boolean;
  form: BookingForm; businessName: string; close: () => void; /** The business's own discount for Huddle users. */ offer?: HuddleOffer;
  /** Books it. Returns what went wrong, if anything. */ book?: (answers: Answers) => string | undefined;
  /** The business is trying its own form: nothing is booked. */ preview?: boolean;
}) {
  const [answers, setAnswers] = useState<Answers>(() => startAnswers(form));
  const [isConfirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  const missing = answersProblem(form, answers);
  const total = answersCents(form, answers);
  const pick = (id: string, value: Answers['picks'][string]) => { setConfirming(false); setAnswers({ ...answers, picks: { ...answers.picks, [id]: value } }); };
  const openSite = () => { if (form.siteLink) void Linking.openURL(form.siteLink).catch(() => setProblem('Couldn’t open their site. Try again.')); };

  if (form.siteOnly && form.siteLink) {
    return (
      <Sheet title={t('Book with {business}', { business: businessName })} close={close}>
        <T size={14} tone={color.soft}>{t('{business} takes bookings on its own site.', { business: businessName })}</T>
        <Button label={t('Book on their site')} icon="share" onPress={openSite} />
        <T size={12} tone={color.muted}>{form.siteLink}</T>
        {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      </Sheet>
    );
  }

  if (done) {
    return (
      <Sheet title={t(asks ? 'Request sent' : 'Booked')} close={close}>
        <T size={15} tone={color.soft}>{asks
          ? t('{business} confirms rooms itself. Nothing is paid until it says yes. Follow it in My bookings.', { business: businessName })
          : t('You’re booked with {business}. It’s in My bookings, where you can change or cancel it.', { business: businessName })}</T>
        <Button label="See my bookings" onPress={() => { close(); app.openBookings(); }} />
      </Sheet>
    );
  }

  return (
    <Sheet title={preview ? t('Preview: how customers see it') : t('Book with {business}', { business: businessName })} close={close}>
      <Group title={form.people.label}>
        <View style={[styles.row, { gap: 14 }]}>
          <RoundButton icon="minus" label={t('Fewer')} disabled={answers.people <= form.people.min} onPress={() => { setConfirming(false); setAnswers({ ...answers, people: answers.people - 1 }); }} />
          <T bold size={22} aria-live="polite" style={{ minWidth: 34, textAlign: 'center' }}>{answers.people}</T>
          <RoundButton icon="plus" label={t('More')} disabled={answers.people >= form.people.max} onPress={() => { setConfirming(false); setAnswers({ ...answers, people: answers.people + 1 }); }} />
          <T size={12} tone={color.muted} style={{ flex: 1 }}>{t('{min} to {max}', { min: form.people.min, max: form.people.max })}</T>
        </View>
      </Group>
      <Group title={t('Day')}>
        <Chips options={Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: dayName(i) }))} chosen={String(answers.day)} onChoose={(id) => { setConfirming(false); setAnswers({ ...answers, day: Number(id) }); }} />
      </Group>
      {form.fields.map((item) => <Question key={item.id} item={item} answers={answers} pick={pick} />)}

      <View style={[styles.box, { gap: 6, padding: 14 }]}>
        {pricedLines(form, answers).map((line, i) => (
          <View key={i} style={styles.row}><T size={13} tone={color.soft} style={{ flex: 1 }}>{line.count > 1 ? `${line.count} × ${line.name}` : line.name}</T><T size={13} tone={color.soft}>{dollars(line.cents)}</T></View>
        ))}
        {offerCents(offer, total) > 0 && (
          <View style={styles.row}><T size={13} tone={color.soft} style={{ flex: 1 }}>{t('{percent}% off for Huddle users', { percent: offer!.percent })}</T><T size={13} tone={color.soft}>−{dollars(offerCents(offer, total))}</T></View>
        )}
        <View style={styles.row}><T bold size={15} style={{ flex: 1 }}>{t('Extras total')}</T><T bold size={15}>{dollars(total - offerCents(offer, total))}</T></View>
        <T size={12} tone={color.muted}>{t('The business confirms the full price, with anything not listed here, before you pay.')}</T>
      </View>

      {missing && <T size={13} tone={color.soft} aria-live="polite">{t(missing.text, missing.values)}</T>}
      {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      {isConfirming && !missing ? (
        <View style={[styles.box, { gap: 8, padding: 14 }]}>
          <T bold size={15}>{t('Book with {business} on {day}?', { business: businessName, day: dayName(answers.day) })}</T>
          {answerLines(form, answers).map((line) => <T key={line} size={13} tone={color.soft}>{line}</T>)}
          <T size={12} tone={color.muted}>{t('Test version: nothing is charged.')}</T>
          <View style={styles.row}>
            <Button small label={preview ? 'Close preview' : asks ? 'Send request' : 'Confirm booking'} style={{ flex: 1 }} onPress={() => {
              if (preview || !book) return close();
              const failed = book(answers);
              if (failed) setProblem(failed); else setDone(true);
            }} />
            <Button small label="Change" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : <Button label="Continue" disabled={!!missing} onPress={() => setConfirming(true)} />}
      {!!form.siteLink && <Button small label="Or book on their site" icon="share" finish="graphite" onPress={openSite} />}
    </Sheet>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ gap: 8 }}><T bold size={13} tone={color.muted}>{title}</T>{children}</View>
);

function Chips({ options, chosen, onChoose }: { options: { id: string; name: string; extra?: string }[]; chosen?: string; onChoose: (id: string) => void }) {
  return (
    <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((choice) => (
        <Pressable key={choice.id} role="radio" aria-checked={choice.id === chosen} onPress={() => onChoose(choice.id)} style={[styles.chip, { minHeight: 40 }]}>
          {choice.id === chosen && <Metal finish="silver" />}
          <T bold size={13} tone={choice.id === chosen ? color.ink : color.soft}>{choice.name}{choice.extra ? ` · ${choice.extra}` : ''}</T>
        </Pressable>
      ))}
    </View>
  );
}

function Question({ item, answers, pick }: { item: BookingField; answers: Answers; pick: (id: string, value: Answers['picks'][string]) => void }) {
  const answer = answers.picks[item.id];
  const each = item.perPerson ? ` ${t('each')}` : '';
  const title = `${item.label}${item.required ? '' : ` (${t('optional')})`}`;
  if (item.kind === 'times' || item.kind === 'choice') {
    return (
      <Group title={title}>
        <Chips options={item.options.map((choice) => ({ id: choice.id, name: choice.name, extra: choice.cents ? `+${dollars(choice.cents)}${each}` : undefined }))}
          chosen={typeof answer === 'string' ? answer : undefined} onChoose={(id) => pick(item.id, id)} />
      </Group>
    );
  }
  if (item.kind === 'extras') {
    const counts = answer && typeof answer === 'object' ? answer : {};
    return (
      <Group title={title}>
        {item.options.map((choice) => {
          const count = counts[choice.id] ?? 0;
          const set = (next: number) => pick(item.id, { ...counts, [choice.id]: Math.max(0, Math.min(formLimits.people, next)) });
          return (
            <View key={choice.id} style={[styles.row, { gap: 10 }]}>
              <View style={{ flex: 1 }}>
                <T size={14}>{choice.name}</T>
                {!!choice.cents && <T size={12} tone={color.muted}>{`${dollars(choice.cents)}${each}`}</T>}
              </View>
              <RoundButton icon="minus" label={t('Fewer {item}', { item: choice.name })} size={34} disabled={!count} onPress={() => set(count - 1)} />
              <T bold size={15} style={{ minWidth: 22, textAlign: 'center' }}>{count}</T>
              <RoundButton icon="plus" label={t('More {item}', { item: choice.name })} size={34} onPress={() => set(count + 1)} />
            </View>
          );
        })}
      </Group>
    );
  }
  if (item.kind === 'yesno') {
    return (
      <Group title={`${title}${item.cents ? ` · ${dollars(item.cents)}${each}` : ''}`}>
        <Chips options={[{ id: 'yes', name: t('Yes') }, { id: 'no', name: t('No') }]} chosen={answer === true ? 'yes' : answer === false ? 'no' : undefined} onChoose={(id) => pick(item.id, id === 'yes')} />
      </Group>
    );
  }
  return (
    <Group title={title}>
      <TextInput accessibilityLabel={item.label} placeholder={item.label} placeholderTextColor={color.faint} value={typeof answer === 'string' ? answer : ''} onChangeText={(text) => pick(item.id, text)}
        maxLength={formLimits.text} multiline keyboardAppearance="dark" style={[styles.field, { minHeight: 46, paddingTop: 12 }]} />
    </Group>
  );
}
