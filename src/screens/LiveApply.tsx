// Signing up to go live: as a Live Connect provider, or as a star on Star Live. Free to join. Four steps: a profile,
// an ID check, a live selfie, then Huddle's review. The badge or tick shows only after the owner approves on the
// review page. Until an ID check partner is connected, those two steps say so, and no ID photo is taken.
import * as Haptics from 'expo-haptics';
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { connectTopics, formProblem, idTypesFor, liveLanguages, type LiveApplication, type LiveForm, type LiveKind, starFieldNames, starFieldOf, starFields } from '../core/liveConnect.ts';
import { t } from '../core/language.ts';
import { flagOf, talkCountries } from '../core/movieTalk.ts';
import { load, save, serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { homeCountry, topicIcons } from './LiveConnect.tsx';
import { talkFetch } from './MovieTalk.tsx';
import { AIWriteButton } from '../ui/AIWrite.tsx';

/** This person's own sign-up, from Huddle's server: undefined while loading, null if they haven't signed up. */
/** Where the phone keeps the last sign-up it sent. */
const signUpKey = 'huddle.liveSignUp';

export function useMyApplication() {
  const [application, setApplication] = useState<LiveApplication | null>();
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    void (async () => {
      try {
        const response = await talkFetch('live/me');
        if (!response.ok || isDone) return;
        const mine = ((await response.json()) as { application: LiveApplication | null }).application;
        // The test server forgets sign-ups when it restarts: the phone keeps the last one sent, and sends it again.
        const kept = mine ? undefined : await load<LiveForm>(signUpKey);
        if (kept && !isDone) {
          const again = await talkFetch('live/apply', { method: 'POST', body: JSON.stringify(kept) });
          if (again.ok && !isDone) { setApplication(((await again.json()) as { application: LiveApplication }).application); return; }
        }
        if (!isDone) setApplication(mine);
      } catch { /* shown as not signed up */ }
    })();
    return () => { isDone = true; };
  }, []);
  return [application, setApplication] as const;
}

/** The Go live button at the top right of the Live screen. It opens the choices: go live now, calls, the blue tick. */
export function GoLiveButton({ open }: { open: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Go live')} hitSlop={6} onPress={() => { void Haptics.selectionAsync(); open(); }}
      style={({ pressed }) => [styles.row, { gap: 7, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: pressed ? '#D70015' : '#FF3B30',
        transform: [{ scale: pressed ? 0.96 : 1 }], shadowColor: '#FF3B30', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } }]}>
      <Icon name="video" size={17} color={color.white} />
      <T bold size={15} tone={color.white} style={{ lineHeight: 19 }}>{t('Go live')}</T>
    </Pressable>
  );
}

/**
 * The choices under Go live. Anyone signed in can go live to an audience now, like Instagram Live. Taking one-to-one
 * calls needs a quick ID check (18+); the blue tick is asked for, and Huddle approves it.
 */
export function GoLiveSheet({ close }: { close: () => void }) {
  const insets = useSafeAreaInsets();
  const [application] = useMyApplication();
  const status = (kind: LiveKind) => (application?.kind === kind ? application.status : undefined);
  const go = (start: () => void) => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); close(); start(); };
  const calls = status('connect');
  const tick = status('star');
  const options = [
    // Each choice says in plain words what it does, then, in colour, anything to do first.
    { id: 'live', icon: 'live' as const, title: t('Go live now'), about: t('Stream a video of yourself. Anyone can watch, comment, send gifts and follow you.'), isRed: true,
      press: () => go(() => app.set({ livePage: 'golive' })) },
    { id: 'calls', icon: 'video' as const, title: t('Take one-to-one calls'),
      about: t('A private video call with one person at a time. People who want to talk about your topics call you, and can send you gifts.'),
      status: calls === 'approved' ? t('Go online in your topics') : calls === 'waiting' ? t('Waiting for your ID check') : t('Needs a quick ID check, 18+'),
      press: () => go(() => (calls === 'approved' && application ? app.set({ livePage: 'call', liveCall: { kind: 'host', mode: 'call', topic: application.topics[0] } }) : app.set({ livePage: 'apply-connect' }))) },
    { id: 'tick', icon: 'check' as const, title: tick === 'approved' ? t('You have the blue tick') : t('Request the blue tick'),
      about: t('A blue tick next to your name shows people it’s really you. For known actors, singers, players and creators.'),
      status: tick === 'waiting' ? t('Waiting for Huddle’s review') : undefined,
      press: () => go(() => app.set({ livePage: 'apply-star' })) },
  ];
  return (
    <SwipeSheet close={close} header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 6 }}>
        <T bold size={20}>{t('Go live')}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16 }}>
        <HostDaysCard />
        {options.map((option, index) => (
          <Pressable key={option.id} role="button" onPress={option.press}
            style={({ pressed }) => [styles.row, { gap: 14, paddingVertical: 14, paddingHorizontal: 4, borderRadius: 14, backgroundColor: pressed ? '#FFFFFF0D' : 'transparent' }]}>
            {option.id === 'tick' ? <View style={[styles.center, { width: 46, height: 46 }]}><VerifiedBadge size={42} /></View> : (
              <View style={[styles.center, { width: 46, height: 46, borderRadius: 23, backgroundColor: option.isRed ? '#E5484D' : '#FFFFFF0F', borderWidth: option.isRed ? 0 : StyleSheet.hairlineWidth, borderColor: '#FFFFFF26' }]}>
                <Icon name={option.icon} size={20} color={color.white} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T bold size={16}>{option.title}</T>
              <T size={13} tone={color.soft}>{option.about}</T>
              {!!option.status && <T bold size={12} tone="#C9BFFF">{option.status}</T>}
            </View>
            <Icon name="next" size={16} color={color.faint} />
            {index < options.length - 1 && <View pointerEvents="none" style={{ position: 'absolute', left: 64, right: 4, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: color.hairline }} />}
          </Pressable>
        ))}
      </View>
    </SwipeSheet>
  );
}

const steps = ['Profile', 'ID check', 'Live selfie', 'Review'] as const;

/** Scrolls the form so the box being typed in sits above the keyboard. */
type Input = ComponentRef<typeof TextInput>;
const Reveal = createContext<(input: Input | null) => void>(() => {});

/** Whether the keyboard is up, so the bottom buttons can step aside for it. */
function useKeyboardShown() {
  const [isShown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return isShown;
}

export function LiveApply({ kind }: { kind: LiveKind }) {
  useApp();
  const insets = useSafeAreaInsets();
  const [application, setApplication] = useMyApplication();
  const country = homeCountry() ?? 'US';
  const [step, setStep] = useState(0);
  const [isEditing, setEditing] = useState(false);
  const [form, setForm] = useState<LiveForm>({ kind, name: app.profile?.name ?? '', bio: '', topics: [], languages: [], country, birth: '', agreed: false });
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [idType, setIdType] = useState<string>(idTypesFor(country)[0]);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const [isPickingLanguages, setPickingLanguages] = useState(false);
  const isKeyboardShown = useKeyboardShown();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  // Once the keyboard is up, the box tapped scrolls to a little below the top of the form.
  const reveal = (input: Input | null) => {
    setTimeout(() => {
      const holder = content.current;
      if (!input || !holder) return;
      input.measureLayout(holder, (_x: number, y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 90), animated: true }), () => {});
    }, 320);
  };
  const birth = year.length === 4 ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}` : '';
  const filled: LiveForm = { ...form, birth };
  const change = (part: Partial<LiveForm>) => { setProblem(undefined); setForm({ ...form, ...part }); };
  const toggle = <V,>(list: V[], one: V, most: number) => (list.includes(one) ? list.filter((item) => item !== one) : list.length < most ? [...list, one] : list);
  const close = () => app.set({ livePage: undefined });
  const mine = application?.kind === kind ? application : undefined;
  const showsStatus = !!mine && !isEditing;
  const countryName = talkCountries.find((one) => one.id === country)?.name;

  const editAgain = () => {
    if (!mine) return;
    const [y, m, d] = mine.birth.split('-');
    setForm({ ...mine, kind, agreed: false });
    setYear(y ?? ''); setMonth(String(Number(m ?? ''))); setDay(String(Number(d ?? '')));
    setStep(0); setEditing(true);
  };
  const next = () => {
    if (step === 0) {
      const wrong = formProblem(filled, new Date());
      if (wrong) { setProblem(t(wrong)); return; }
    }
    setProblem(undefined);
    setStep(step + 1);
  };
  const send = async () => {
    setSending(true);
    try {
      const response = await talkFetch('live/apply', { method: 'POST', body: JSON.stringify(filled) });
      const answer = (await response.json()) as { application?: LiveApplication; error?: string };
      if (!response.ok || !answer.application) { setProblem(t(answer.error ?? 'Something went wrong. Try again.')); return; }
      save(signUpKey, filled);
      setApplication(answer.application);
      setEditing(false);
    } catch {
      setProblem(t('Sign-up needs Huddle’s server, which isn’t connected right now.'));
    } finally { setSending(false); }
  };
  const takeBack = async () => {
    try { await talkFetch('live/me', { method: 'DELETE' }); save(signUpKey, undefined); setApplication(null); setStep(0); } catch { /* tried again by tapping again */ }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 6 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => (step > 0 && !showsStatus ? setStep(step - 1) : close())} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <T bold size={21} numberOfLines={1} style={{ flex: 1, lineHeight: 26 }}>{kind === 'star' ? t('Request the blue tick') : t('Take one-to-one calls')}</T>
        <View style={{ borderRadius: 11, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: color.bright, marginRight: 6 }}>
          <T bold size={12} tone="#000000" style={{ lineHeight: 16 }}>{t('Free to join')}</T>
        </View>
      </View>

      <Stepper at={showsStatus ? 3 : step} isDone={showsStatus && mine?.status === 'approved'} />

      <Reveal.Provider value={reveal}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 20, gap: 14 }}>
        <View ref={content} collapsable={false} style={{ gap: 14 }}>
        {showsStatus && mine && <Status application={mine} kind={kind} editAgain={editAgain} takeBack={() => void takeBack()} />}

        {!showsStatus && step === 0 && (
          <>
            <Heading title={t('Your profile')} sub={kind === 'star' ? t('Fans see your name, what you’re known for and a few words about you.') : t('People see your name, topics, languages and a few words about you before a call.')} />
            <Field label={t('Name people see')} value={form.name} onChange={(name) => change({ name })} most={40} />
            {kind === 'star' && (
              <>
                <Field label={t('Known for')} hint={t('Such as Telugu film actor, or cricket player')} value={form.knownFor ?? ''} onChange={(knownFor) => change({ knownFor })} most={80} />
                <View style={{ gap: 8 }}>
                  <T bold size={13} tone={color.muted}>{t('What you do')}</T>
                  <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                    {starFields.map((one) => <Chip key={one} label={t(starFieldNames[one])} isOn={starFieldOf(form.field, form.knownFor ?? '') === one} onPress={() => change({ field: one })} />)}
                  </View>
                </View>
                <Field label={t('Proof it’s you · optional')} hint={t('https:// your official page')} value={form.link ?? ''} onChange={(link) => change({ link })} most={200} isLink
                  note={t('A link to your verified Instagram, YouTube, Wikipedia or official website. It helps Huddle check you’re really you before giving the tick. Fans never see it.')} />
              </>
            )}
            {kind === 'connect' && (
              <Group label={t('Topics · up to three')}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {connectTopics.map((topic) => (
                    <Chip key={topic.id} label={t(topic.title)} icon={topicIcons[topic.id]} isOn={form.topics.includes(topic.id)} onPress={() => change({ topics: toggle(form.topics, topic.id, 3) })} />
                  ))}
                </View>
              </Group>
            )}
            {kind === 'connect' && (
              <Group label={t('People find you under')}>
                <View style={[styles.row, { gap: 8 }]}>
                  {([['f', 'Women'], ['m', 'Men']] as const).map(([id, label]) => <Chip key={id} label={t(label)} isOn={form.gender === id} onPress={() => change({ gender: id })} grows />)}
                </View>
                <GenderFilterRow hides={!!form.hidesGender} change={(hidesGender) => change({ hidesGender })} />
              </Group>
            )}
            <Group label={t('Languages you talk in')}>
              {/* A dropdown: what's picked, and a list to search and tick, up to six. */}
              <Pressable role="button" accessibilityLabel={t('Pick languages')} onPress={() => setPickingLanguages(true)}
                style={({ pressed }) => [styles.row, { gap: 10, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <Icon name="globe" size={17} color={color.soft} />
                <T size={15} tone={form.languages.length ? color.white : color.faint} style={{ flex: 1, lineHeight: 20 }}>
                  {form.languages.length ? form.languages.map((language) => t(language)).join(', ') : t('Pick languages')}
                </T>
                <Icon name="down" size={16} color={color.muted} />
              </Pressable>
            </Group>
            <Group label={t('Date of birth · you must be 18 or older')}>
              <View style={[styles.row, { gap: 8 }]}>
                <Box value={day} onChange={(text) => { setProblem(undefined); setDay(text.replace(/\D/g, '').slice(0, 2)); }} hint={t('DD')} label={t('Day')} />
                <Box value={month} onChange={(text) => { setProblem(undefined); setMonth(text.replace(/\D/g, '').slice(0, 2)); }} hint={t('MM')} label={t('Month')} />
                <Box value={year} onChange={(text) => { setProblem(undefined); setYear(text.replace(/\D/g, '').slice(0, 4)); }} hint={t('YYYY')} label={t('Year')} wide />
              </View>
            </Group>
            <Field label={t('About you')} hint={kind === 'star' ? t('What fans can expect when you go live') : t('What people can talk to you about')} value={form.bio} onChange={(bio) => change({ bio })} most={300} isLong hasAI />
            <Pressable role="checkbox" aria-checked={form.agreed} onPress={() => change({ agreed: !form.agreed })} style={[styles.row, { gap: 12, alignItems: 'flex-start', padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
              <View style={[styles.center, { width: 22, height: 22, borderRadius: 7, marginTop: 1, borderWidth: 1.5, borderColor: form.agreed ? '#F5F5F7' : color.lineStrong, backgroundColor: form.agreed ? '#F5F5F7' : 'transparent' }]}>
                {form.agreed && <Icon name="check" size={14} color="#000000" />}
              </View>
              <T size={13} tone={color.soft} style={{ flex: 1, lineHeight: 19 }}>{t('I’m 18 or older and agree to the rules: no sexual content, no flirting for money, and no phone numbers, links or other apps. Breaking them removes the badge and payouts.')}</T>
            </Pressable>
          </>
        )}

        {!showsStatus && step === 1 && (
          <>
            <Heading title={t('Check your ID')} sub={t('Everyone who goes live must be 18 or older. Your ID stays with Huddle’s ID check partner, not on Huddle’s servers.')} />
            <View role="radiogroup" accessibilityLabel={t('ID type')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {idTypesFor(country).map((type) => <Chip key={type} label={t(type)} isOn={idType === type} onPress={() => setIdType(type)} />)}
            </View>
            <View style={[styles.row, { gap: 8 }]}>
              {[t('Photo of front'), t('Photo of back')].map((label) => (
                <View key={label} style={[styles.center, { flex: 1, height: 108, gap: 8, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.lineStrong, backgroundColor: color.panel, opacity: 0.6 }]}>
                  <Icon name="image" size={24} color={color.muted} />
                  <T bold size={13} tone={color.muted}>{label}</T>
                </View>
              ))}
            </View>
            <NotConnected words={t('The ID check partner isn’t connected yet, so there’s nothing to photograph today. Once it is, you’ll take the photos here. You can still send your sign-up: Huddle reviews it, and the check happens before you can go live.')} />
            {countryName && <T size={12} tone={color.faint}>{`${flagOf(country)} ${t('IDs for {country}', { country: t(countryName) })}`}</T>}
          </>
        )}

        {!showsStatus && step === 2 && (
          <>
            <Heading title={t('A 10 second live selfie')} sub={t('It matches your face to your ID, so nobody can go live as someone else.')} />
            <View style={[styles.center, { alignSelf: 'center', width: 180, height: 180, borderRadius: 90, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.lineStrong, backgroundColor: color.panel, opacity: 0.6 }]}>
              <Icon name="person" size={48} color={color.muted} />
            </View>
            <NotConnected words={t('The selfie check comes with the ID check partner. Until then, send your sign-up and Huddle will review your profile.')} />
            <View style={{ gap: 6, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
              <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('You’re sending').toUpperCase()}</T>
              <T size={14} tone={color.soft} style={{ lineHeight: 20 }}>
                {[form.name, kind === 'star' ? form.knownFor : form.topics.map((id) => t(connectTopics.find((topic) => topic.id === id)?.title ?? id)).join(', '), form.languages.map((language) => t(language)).join(', ')].filter(Boolean).join(' · ')}
              </T>
            </View>
          </>
        )}
        {!!problem && <T size={13} tone={color.dangerText} aria-live="polite" style={{ lineHeight: 18 }}>{problem}</T>}
        </View>
      </ScrollView>
      </Reveal.Provider>

      {!showsStatus && !isKeyboardShown && (
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 8, borderTopWidth: 1, borderTopColor: '#1F2024' }}>
          <Pressable role="button" disabled={isSending} onPress={() => (step < 2 ? next() : void send())}
            style={({ pressed }) => [styles.center, { height: 52, borderRadius: 26, backgroundColor: pressed || isSending ? '#C7C7CC' : '#F5F5F7' }]}>
            <T bold size={16} tone="#000000">{isSending ? t('Sending…') : step === 0 ? t('Continue to ID check') : step === 1 ? t('Continue to selfie') : t('Send for review')}</T>
          </Pressable>
          <T size={11} tone={color.faint} style={{ textAlign: 'center', lineHeight: 15 }}>{t('No sexual content, no off-app contact. Breaking the rules removes your badge and payouts.')}</T>
        </View>
      )}
      {isPickingLanguages && (
        <LanguageSheet picked={form.languages} close={() => setPickingLanguages(false)} pick={(language) => change({ languages: toggle(form.languages, language, 6) })} />
      )}
    </KeyboardAvoidingView>
  );
}

/** The languages dropdown: search, tap to tick or untick, up to six. Drags down to close. */
function LanguageSheet({ picked, pick, close }: { picked: string[]; pick: (language: string) => void; close: () => void }) {
  const [typed, setTyped] = useState('');
  const shown = liveLanguages.filter((language) => `${language} ${t(language)}`.toLowerCase().includes(typed.trim().toLowerCase()));
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ height: '75%' }} header={
      <>
        <View style={[styles.row, { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }]}>
          <T bold size={18} style={{ flex: 1 }}>{t('Languages you talk in')}</T>
          <T size={13} tone={color.muted}>{t('{count} of 6', { count: String(picked.length) })}</T>
        </View>
        <View style={[styles.row, { marginHorizontal: 18, marginBottom: 8, gap: 8, paddingHorizontal: 12, height: 44, borderRadius: 14, backgroundColor: '#2C2C2E' }]}>
          <Icon name="search" size={16} color={color.muted} />
          <TextInput accessibilityLabel={t('Search languages')} placeholder={t('Search languages')} placeholderTextColor={color.faint} value={typed} onChangeText={setTyped}
            keyboardAppearance="dark" autoCorrect={false} style={{ flex: 1, color: color.white, fontSize: 16 }} />
        </View>
      </>
    }>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 30 }}>
        {shown.map((language, i) => {
          const isOn = picked.includes(language);
          return (
            <Pressable key={language} role="checkbox" aria-checked={isOn} onPress={() => pick(language)}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, borderTopWidth: i ? 1 : 0, borderTopColor: '#FFFFFF12', opacity: pressed ? 0.6 : 1 }]}>
              <T size={16} style={{ flex: 1 }}>{t(language)}</T>
              <View style={[styles.center, { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: isOn ? '#F5F5F7' : color.lineStrong, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                {isOn && <Icon name="check" size={14} color="#000000" />}
              </View>
            </Pressable>
          );
        })}
        {shown.length === 0 && <T size={14} tone={color.muted} style={{ paddingVertical: 20, textAlign: 'center' }}>{t('No language by that name')}</T>}
      </ScrollView>
      <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 26 }}>
        <Pressable role="button" onPress={close} style={({ pressed }) => [styles.center, { height: 50, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={16} tone="#000000">{t('Done')}</T>
        </Pressable>
      </View>
    </SwipeSheet>
  );
}

/** Profile, ID check, Live selfie, Review: done ones get a check, the one now is white. */
function Stepper({ at, isDone }: { at: number; isDone: boolean }) {
  return (
    <View style={[styles.row, { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10, alignItems: 'flex-start', borderBottomWidth: 1, borderBottomColor: '#1F2024' }]}>
      {steps.map((name, i) => {
        const isPast = i < at || isDone;
        const isNow = i === at && !isDone;
        return (
          <View key={name} style={[styles.row, { flex: i < steps.length - 1 ? 1 : 0, alignItems: 'flex-start' }]}>
            <View style={{ alignItems: 'center', gap: 5, width: 62 }}>
              <View style={[styles.center, { width: 28, height: 28, borderRadius: 14, backgroundColor: isPast ? '#3DD68C' : isNow ? '#F5F5F7' : 'transparent', borderWidth: isPast || isNow ? 0 : 1.5, borderColor: color.lineStrong }]}>
                {isPast ? <Icon name="check" size={14} color="#000000" /> : <T bold size={13} tone={isNow ? '#000000' : color.muted}>{i + 1}</T>}
              </View>
              <T bold={isNow} size={11} tone={isNow ? color.white : color.muted} numberOfLines={1}>{t(name)}</T>
            </View>
            {i < steps.length - 1 && <View style={{ flex: 1, height: 2, marginTop: 13, marginHorizontal: -10, backgroundColor: isPast ? '#3DD68C' : color.edge }} />}
          </View>
        );
      })}
    </View>
  );
}

/** Where a sent sign-up is: waiting, approved or declined, with what can be done next. */
/** "Don't show me in the gender filter": people who pick Women or Men don't find this host, only people who pick Anyone. */
type HostDays = { days: number; isStarted: boolean; daysLeft: number; isOver: boolean };

/**
 * A host's free days, at the top of Go Live: "Become a host · 15 days free" before the first live, then how many are
 * left. The server counts them. After them, going live stays open until a host plan is on sale.
 */
function HostDaysCard() {
  const [host, setHost] = useState<HostDays>();
  useEffect(() => {
    let isDone = false;
    void talkFetch('live/host').then(async (response) => { if (response.ok && !isDone) setHost(((await response.json()) as { host: HostDays }).host); }).catch(() => {});
    return () => { isDone = true; };
  }, []);
  if (!host) return null;
  const title = !host.isStarted ? t('Become a host · {days} days free', { days: String(host.days) })
    : host.isOver ? t('Your {days} free host days are over', { days: String(host.days) })
    : host.daysLeft === 1 ? t('1 free host day left') : t('{count} free host days left', { count: String(host.daysLeft) });
  const detail = !host.isStarted ? t('Your free days start the first time you go live. Watching lives is always free.')
    : host.isOver ? t('Host plans are coming soon. You can keep going live for now.')
    : t('Go live as much as you like. Watching lives is always free.');
  return (
    <View style={[styles.row, { gap: 12, padding: 14, marginBottom: 6, borderRadius: 18, borderWidth: 1, borderColor: '#8E7CFF59', backgroundColor: '#8E7CFF1F' }]}>
      <View style={[styles.center, { width: 40, height: 40, borderRadius: 12, backgroundColor: '#8E7CFF59' }]}><Icon name="sparkle" size={18} color={color.white} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{title}</T>
        <T size={12} tone={color.soft} style={{ lineHeight: 17 }}>{detail}</T>
      </View>
    </View>
  );
}

function GenderFilterRow({ hides, change }: { hides: boolean; change: (hides: boolean) => void }) {
  return (
    <View style={[styles.row, { gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{t('Don’t show me in the gender filter')}</T>
        <T size={12} tone={color.muted}>{t('Your live still shows to everyone as usual. It just won’t appear when someone filters by Women or Men.')}</T>
      </View>
      <Switch value={hides} onValueChange={change} accessibilityLabel={t('Don’t show me in the gender filter')} />
    </View>
  );
}

/** The same switch once signed up: it changes straight away, with no new review. */
function HidesGenderNow({ application }: { application: LiveApplication }) {
  const [hides, setHides] = useState(!!application.hidesGender);
  return <GenderFilterRow hides={hides} change={(next) => {
    void Haptics.selectionAsync();
    setHides(next);
    void talkFetch('live/gender-filter', { method: 'POST', body: JSON.stringify({ hides: next }) }).then((response) => { if (!response.ok) setHides(!next); }).catch(() => setHides(!next));
  }} />;
}

function Status({ application, kind, editAgain, takeBack }: { application: LiveApplication; kind: LiveKind; editAgain: () => void; takeBack: () => void }) {
  const isApproved = application.status === 'approved';
  const isDeclined = application.status === 'declined';
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: 26, paddingHorizontal: 18, borderRadius: 24, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
        <View style={[styles.center, { width: 60, height: 60, borderRadius: 30, backgroundColor: isApproved ? '#F5F5F7' : color.surface, borderWidth: 1, borderColor: color.edge }]}>
          <Icon name={isApproved ? 'check' : isDeclined ? 'close' : 'sparkle'} size={26} color={isApproved ? '#000000' : isDeclined ? color.dangerText : color.bright} />
        </View>
        <T bold size={18} style={{ textAlign: 'center' }}>
          {isApproved ? (kind === 'star' ? t('You have the blue tick') : t('You have the Official badge')) : isDeclined ? t('Your sign-up wasn’t approved') : t('Waiting for Huddle’s review')}
        </T>
        <T size={13} tone={isDeclined ? color.dangerText : color.muted} style={{ textAlign: 'center', lineHeight: 19 }}>
          {isApproved ? (kind === 'star' ? t('The blue tick shows on your lives. People who follow you see you at the top of Live.') : t('Tap Go live on the Live screen, then Take one-to-one calls.'))
            : isDeclined ? (application.note ?? t('Change it and send it again.'))
            : kind === 'star' ? t('Huddle checks it’s really you. Usually within a few hours.') : t('Usually approved within minutes after your ID check.')}
        </T>
      </View>
      <View style={{ gap: 6, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
        <T bold size={15}>{application.name}</T>
        <T size={13} tone={color.muted} style={{ lineHeight: 18 }}>
          {[kind === 'star' ? application.knownFor : application.topics.map((id) => t(connectTopics.find((topic) => topic.id === id)?.title ?? id)).join(', '), application.languages.map((language) => t(language)).join(', ')].filter(Boolean).join(' · ')}
        </T>
        <T size={13} tone={color.soft} style={{ lineHeight: 19 }}>{application.bio}</T>
      </View>
      {kind === 'connect' && <HidesGenderNow application={application} />}
      {/* Approved: straight to it, without going back to the Live screen. */}
      {isApproved && (
        <Pressable role="button" onPress={() => app.set(kind === 'connect' ? { livePage: 'call', liveCall: { kind: 'host', mode: 'call', topic: application.topics[0] } } : { livePage: 'golive' })}
          style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 52, borderRadius: 26, backgroundColor: pressed ? '#D70015' : '#FF3B30' }]}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color.white }} />
          <T bold size={16}>{kind === 'connect' ? t('Go online for calls') : t('Go live now')}</T>
        </Pressable>
      )}
      <View style={[styles.row, { gap: 10 }]}>
        <Pressable role="button" onPress={editAgain} style={({ pressed }) => [styles.center, { flex: 1, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={15} tone="#000000">{isDeclined ? t('Change and send again') : t('Change details')}</T>
        </Pressable>
        <Pressable role="button" onPress={takeBack} style={({ pressed }) => [styles.center, { flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#262628' : color.surface }]}>
          <T bold size={15} tone={color.dangerText}>{isApproved ? t('Stop going live') : t('Take back sign-up')}</T>
        </Pressable>
      </View>
      {isApproved && <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Changing your details sends them for review again.')}</T>}
    </View>
  );
}

function Heading({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={{ gap: 4 }}>
      <T bold size={20} style={{ lineHeight: 25 }}>{title}</T>
      <T size={13} tone={color.muted} style={{ lineHeight: 19 }}>{sub}</T>
    </View>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{label.toUpperCase()}</T>
      {children}
    </View>
  );
}

function Field({ label, hint, value, onChange, most, isLong, isLink, note, hasAI }: { label: string; hint?: string; value: string; onChange: (text: string) => void; most: number; isLong?: boolean; isLink?: boolean; hasAI?: boolean; note?: string }) {
  const reveal = useContext(Reveal);
  const input = useRef<Input>(null);
  return (
    <Group label={label}>
      <TextInput ref={input} onFocus={() => reveal(input.current)} accessibilityLabel={label} placeholder={hint} placeholderTextColor={color.faint} value={value} onChangeText={onChange} maxLength={most} keyboardAppearance="dark"
        multiline={isLong} autoCapitalize={isLink ? 'none' : 'sentences'} autoCorrect={!isLink} keyboardType={isLink ? 'url' : 'default'}
        style={{ minHeight: isLong ? 104 : 48, paddingHorizontal: 14, paddingTop: isLong ? 12 : 0, paddingBottom: isLong ? 12 : 0, borderRadius: 16, borderWidth: 1, borderColor: color.edge,
          backgroundColor: color.card, color: color.white, fontSize: 15, textAlignVertical: isLong ? 'top' : 'center', paddingRight: hasAI ? 54 : 14 }} />
      {/* ✦ writes it with AI; it shows in a sheet to read and edit, and goes in the box only on Use this. */}
      {hasAI && <View style={{ position: 'absolute', right: 8, top: 34 }}><AIWriteButton kind="host" value={value} use={onChange} /></View>}
      {isLong && <T size={11} tone={color.faint} style={{ alignSelf: 'flex-end' }}>{`${value.length}/${most}`}</T>}
      {!!note && <T size={12} tone={color.faint} style={{ lineHeight: 17 }}>{note}</T>}
    </Group>
  );
}

function Box({ value, onChange, hint, label, wide }: { value: string; onChange: (text: string) => void; hint: string; label: string; wide?: boolean }) {
  const reveal = useContext(Reveal);
  const input = useRef<Input>(null);
  return (
    <TextInput ref={input} onFocus={() => reveal(input.current)} returnKeyType="done" accessibilityLabel={label} placeholder={hint} placeholderTextColor={color.faint} value={value} onChangeText={onChange} keyboardType="number-pad" keyboardAppearance="dark"
      style={{ flex: wide ? 1.6 : 1, height: 48, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, color: color.white, fontSize: 16, textAlign: 'center' }} />
  );
}

function Chip({ label, icon, isOn, onPress, grows }: { label: string; icon?: Parameters<typeof Icon>[0]['name']; isOn: boolean; onPress: () => void; grows?: boolean }) {
  return (
    <Pressable role="checkbox" aria-checked={isOn} onPress={onPress}
      style={({ pressed }) => [styles.row, { gap: 6, flex: grows ? 1 : undefined, justifyContent: 'center', height: 38, paddingHorizontal: 13, borderRadius: 19, borderWidth: 1,
        borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : pressed ? '#262628' : color.card }]}>
      {!!icon && <Icon name={icon} size={13} color={isOn ? '#000000' : color.soft} />}
      <T bold size={13} tone={isOn ? '#000000' : color.soft} style={{ lineHeight: 17 }}>{label}</T>
    </Pressable>
  );
}

function NotConnected({ words }: { words: string }) {
  return (
    <View style={[styles.row, { gap: 10, alignItems: 'flex-start', padding: 14, borderRadius: 18, borderWidth: 1, borderColor: '#FFB34055', backgroundColor: '#FFB34012' }]}>
      <Icon name="lock" size={16} color="#FFB340" />
      <T size={13} tone={color.soft} style={{ flex: 1, lineHeight: 19 }}>{words}</T>
    </View>
  );
}
