import { t } from '../core/language.ts';
import { MoreLanguages } from './LanguagePicker.tsx';
import { useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Button, Field, Metal, RoundButton, T, Title, Wallpaper, styles, KeyboardScreen } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { HomeCountry } from './HomeCountry.tsx';
import { countryPrices, type CountryPrices } from '../core/aiLimit.ts';

/** Most numbers are 7 to 12 digits without the country code. US and Indian ones are exactly 10. */
const isNumber = (country: CountryPrices, digits: string) => (['US', 'IN'].includes(country.id) ? digits.length === 10 : digits.length >= 7 && digits.length <= 12);

export function SignIn() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [country, setCountry] = useState<CountryPrices>(countryPrices[0]);
  const [phone, setPhone] = useState('');
  const [sentCode, setSentCode] = useState('');
  const [code, setCode] = useState('');
  const [isWrong, setWrong] = useState(false);
  const [name, setName] = useState('');
  const digits = phone.replace(/\D/g, '');

  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const fullPhone = `${country.phone}${digits}`;
  /** Huddle's server texts the code (Twilio). Testing without Twilio keys, it answers a test code to show here. */
  const sendCode = async () => {
    setCode(''); setWrong(false); setProblem(undefined);
    if (!app.aiServer) { setSentCode(String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')); setStep(2); return; }
    setBusy(true);
    try { const sent = await app.aiServer.sendPhoneCode(fullPhone); setSentCode(sent.testCode ?? ''); setStep(2); }
    catch (error) { setProblem((error as { code?: string }).code === 'too-many' ? 'Too many codes for now. Try again in an hour.' : 'Couldn’t send the code. Check the number and try again.'); }
    finally { setBusy(false); }
  };
  const verify = async () => {
    if (!app.aiServer) { if (code === sentCode) setStep(3); else setWrong(true); return; }
    setBusy(true);
    try { const checked = await app.aiServer.checkPhoneCode(fullPhone, code); app.setFriends(checked.friends); setStep(3); }
    catch { setWrong(true); } finally { setBusy(false); }
  };
  const finish = () => app.signIn(name.trim(), `${country.phone} ${digits}`, country.id);

  return (
    // The number pad has no Done key: tapping outside the field closes it, and the screen moves up so the button stays visible.
    <KeyboardScreen>
    <Pressable accessible={false} onPress={Keyboard.dismiss}
      style={{ flex: 1, paddingHorizontal: 24, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20, cursor: 'auto' }}>
      {step === 0 && <Wallpaper />}
      {step > 0 && (
        <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 28 }]}>
          <RoundButton icon="back" label="Back" onPress={() => setStep(step - 1)} />
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${step} of 4`}>
            {[1, 2, 3, 4].map((i) => (
              <View key={i} style={{ width: i === step ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i <= step ? color.bright : '#3A3C42' }} />
            ))}
          </View>
          <View style={{ width: 44 }} />
        </View>
      )}

      {step === 0 && (
        <>
          <View style={[styles.center, { flex: 1, gap: 14 }]}>
            <View style={[styles.center, { width: 84, height: 84, borderRadius: 24, overflow: 'hidden', borderWidth: 1, borderColor: color.silverLine }]}>
              <Metal finish="silver" />
              <Icon name="logo" size={44} color={color.ink} />
            </View>
            <Title size={44} tone={color.brand}>Huddle</Title>
            <T size={16} tone={color.soft} style={{ textAlign: 'center', maxWidth: 310, paddingHorizontal: 10, backgroundColor: color.wallpaper }}>{t('Chat with friends, and get AI help only when you ask.')}</T>
          </View>
          <View style={{ marginBottom: 18 }}><MoreLanguages /></View>
          <Button label="Continue with phone number" onPress={() => setStep(1)} />
        </>
      )}

      {step === 1 && (
        <Step title="What's your number?" detail="Pick your country, then we'll confirm it's you with a code." action={isBusy ? 'Sending…' : 'Send code'} isReady={isNumber(country, digits) && !isBusy} onDone={() => void sendCode()}>
          <HomeCountry chosen={country} onChoose={setCountry} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={[styles.field, styles.center, { width: 72 }]}><T bold size={16}>{country.phone}</T></View>
            <Field label="Phone number" placeholder={country.id === 'US' ? '(512) 555-0147' : country.id === 'IN' ? '98765 43210' : 'Phone number'} value={phone} onChangeText={setPhone}
              keyboardType="phone-pad" autoComplete="tel-national" style={{ flex: 1, minWidth: 0 }} />
          </View>
          {!!problem && <T size={14} tone={color.dangerText}>{t(problem)}</T>}
          <T size={13} tone={color.muted}>{t('Huddle shows prices for your country. You can change it later in Settings.')}</T>
        </Step>
      )}

      {step === 2 && (
        <Step title="Enter the code" detail={`${country.phone} ${digits}`} action={isBusy ? 'Checking…' : 'Verify'} isReady={code.length === 6 && !isBusy} onDone={() => void verify()}>
          <Field label="6-digit code" value={code} onChangeText={(text) => { setCode(text.replace(/\D/g, '')); setWrong(false); }}
            keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} autoFocus />
          {isWrong && <T size={14} tone={color.dangerText}>{t("That code doesn't match. Check it and try again.")}</T>}
          {sentCode
            ? <T size={14} tone={color.soft}>{t('Test version: no text was sent. Your code is {code}.', { code: sentCode })}</T>
            : <T size={14} tone={color.soft}>{t('We texted a 6-digit code to this number.')}</T>}
          <Pressable role="button" onPress={() => void sendCode()} disabled={isBusy} style={{ alignSelf: 'flex-start', paddingVertical: 8 }}>
            <T bold size={14} tone={color.soft}>{t('Send a new code')}</T>
          </Pressable>
        </Step>
      )}

      {step === 3 && (
        <Step title="Set up your profile" detail="Friends see your name." action="Continue" isReady={!!name.trim()} onDone={() => setStep(4)}>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="given-name" maxLength={40} autoFocus onSubmitEditing={() => name.trim() && setStep(4)} />
        </Step>
      )}

      {/* Why Huddle asks, before the phone's own questions: one for location, then one for notifications. */}
      {step === 4 && (
        <Step title="Stay in the loop" detail="Next, your phone asks two quick questions. Tap Allow for both." action="Start chatting" isReady onDone={finish}>
          <View style={{ gap: 12 }}>
            <Reason icon="chats" title="A ting for every message" detail="Hear new messages and friend requests, even when Huddle is closed." />
            <Reason icon="phone" title="A ring when friends call" detail="Answer calls right away." />
            <Reason icon="pin" title="Your city" detail="For places, showtimes and Reviews near you. Only your city leaves the phone." />
          </View>
        </Step>
      )}
    </Pressable>
    </KeyboardScreen>
  );
}

function Step({ title, detail, action, isReady, onDone, children }: {
  title: string; detail: string; action: string; isReady: boolean; onDone: () => void; children: React.ReactNode;
}) {
  return (
    <View style={{ flex: 1, gap: 22 }}>
      <View style={{ gap: 8 }}>
        <Title>{t(title)}</Title>
        <T tone={color.muted}>{t(detail)}</T>
      </View>
      {children}
      <Button label={action} onPress={onDone} disabled={!isReady} style={{ marginTop: 'auto' }} />
    </View>
  );
}

function Reason({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  return (
    <View style={[styles.row, { gap: 14, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface }]}>
      <View style={[styles.center, { width: 40, height: 40, borderRadius: 20, backgroundColor: color.raised }]}><Icon name={icon} size={18} color={color.white} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{t(title)}</T>
        <T size={13} tone={color.muted}>{t(detail)}</T>
      </View>
    </View>
  );
}
