import { t } from '../core/language.ts';
import { LanguagePicker } from './LanguagePicker.tsx';
import { useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, Metal, RoundButton, T, Title, Wallpaper, styles, KeyboardScreen } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const countries = [{ code: '+1', name: 'US' }, { code: '+91', name: 'IN' }];

export function SignIn() {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [country, setCountry] = useState(countries[0]);
  const [phone, setPhone] = useState('');
  const [sentCode, setSentCode] = useState('');
  const [code, setCode] = useState('');
  const [isWrong, setWrong] = useState(false);
  const [name, setName] = useState('');
  const digits = phone.replace(/\D/g, '');

  /** Stands in for a text-message service, which needs a server. */
  const sendCode = () => {
    setSentCode(String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0'));
    setCode('');
    setWrong(false);
    setStep(2);
  };
  const verify = () => (code === sentCode ? setStep(3) : setWrong(true));
  const finish = () => app.signIn(name.trim(), `${country.code} ${digits}`);

  return (
    // The number pad has no Done key: tapping outside the field closes it, and the screen moves up so the button stays visible.
    <KeyboardScreen>
    <Pressable accessible={false} onPress={Keyboard.dismiss}
      style={{ flex: 1, paddingHorizontal: 24, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20, cursor: 'auto' }}>
      {step === 0 && <Wallpaper />}
      {step > 0 && (
        <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 28 }]}>
          <RoundButton icon="back" label="Back" onPress={() => setStep(step - 1)} />
          <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel={`Step ${step} of 3`}>
            {[1, 2, 3].map((i) => (
              <View key={i} style={{ width: i === step ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i <= step ? color.bright : '#3A3C42' }} />
            ))}
          </View>
          <View style={{ width: 44 }} />
        </View>
      )}

      {step === 0 && (
        <>
          <View style={[styles.center, { flex: 1, gap: 14 }]}>
            {/* The glow sits outside the tile, which clips its own metal. */}
            <View style={{ borderRadius: 24, backgroundColor: color.brand, shadowColor: color.white, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 0 } }}>
              <View style={[styles.center, { width: 84, height: 84, borderRadius: 24, overflow: 'hidden' }]}>
                <Metal finish="silver" />
                <Icon name="logo" size={44} color={color.ink} />
              </View>
            </View>
            <Title size={44} tone={color.brand} glows>Huddle</Title>
            <T size={16} tone={color.soft} style={{ textAlign: 'center', maxWidth: 310, paddingHorizontal: 10, backgroundColor: color.wallpaper }}>{t('Chat with friends, plan together, and get AI help only when you ask.')}</T>
          </View>
          <View style={{ marginBottom: 18 }}><LanguagePicker /></View>
          <Button label="Continue with phone number" onPress={() => setStep(1)} />
        </>
      )}

      {step === 1 && (
        <Step title="What's your number?" detail="We'll confirm it's you with a code." action="Send code" isReady={digits.length === 10} onDone={sendCode}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable role="button" accessibilityLabel={`Country code ${country.name} ${country.code}. Tap to change.`}
              onPress={() => setCountry(countries[(countries.indexOf(country) + 1) % countries.length])}
              style={[styles.field, styles.center, { width: 92 }]}>
              <T bold size={16}>{country.code} <T size={12} tone={color.muted}>{country.name}</T></T>
            </Pressable>
            <Field label="Phone number" placeholder={country.code === '+1' ? '(512) 555-0147' : '98765 43210'} value={phone} onChangeText={setPhone}
              keyboardType="phone-pad" autoComplete="tel-national" autoFocus style={{ flex: 1, minWidth: 0 }} />
          </View>
        </Step>
      )}

      {step === 2 && (
        <Step title="Enter the code" detail={`${country.code} ${digits}`} action="Verify" isReady={code.length === 6} onDone={verify}>
          <Field label="6-digit code" value={code} onChangeText={(text) => { setCode(text.replace(/\D/g, '')); setWrong(false); }}
            keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} autoFocus />
          {isWrong && <T size={14} tone={color.dangerText}>{t("That code doesn't match. Check it and try again.")}</T>}
          <T size={14} tone={color.soft}>{t('Test version: no text was sent. Your code is {code}.', { code: sentCode })}</T>
        </Step>
      )}

      {step === 3 && (
        <Step title="Set up your profile" detail="Friends see your name." action="Start chatting" isReady={!!name.trim()} onDone={finish}>
          <Field label="Your name" value={name} onChangeText={setName} autoComplete="given-name" maxLength={40} autoFocus onSubmitEditing={() => name.trim() && finish()} />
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
