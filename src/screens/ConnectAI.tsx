import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { isWebPreview } from '../storage.ts';
import { Button, Field, Metal, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { AIControls } from './Settings.tsx';
import { color } from '../ui/theme.ts';

export function ConnectAI() {
  const insets = useSafeAreaInsets();
  const { ai } = app;
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.row, { gap: 12, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 8 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ isConnectingAI: false })} />
        <Title size={24}>Connect your AI</Title>
      </View>
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        <T size={14} tone={color.muted}>Pick the AI that helps you in Huddle. Its suggestions stay private until you tap Share.</T>
        <Option mark="H" name="Huddle AI" detail={app.aiServer ? 'Simple requests stay on this phone. Huddle sends the rest to Claude.' : 'Simple built-in helper that runs on this phone'} isActive={ai.provider === 'huddle'}>
          {ai.provider !== 'huddle' && <Button small label="Use Huddle AI" onPress={() => app.choose({ provider: 'huddle' })} />}
        </Option>
        <Option mark="G" name="ChatGPT" detail="Not available yet" isActive={false} />
        <Option mark="C" name="Claude" detail="Uses your Claude API key, billed by Anthropic" isActive={ai.provider === 'claude'}><ClaudeControls /></Option>

        <T bold size={13} tone={color.muted} style={{ marginTop: 6 }}>What the AI can do</T>
        <AIControls />
        <T size={12} tone={color.faint}>With Claude on, your questions go to Anthropic. So do up to 12 recent messages, including your friend's, when either switch above is on. Spelling is always checked on this phone. Claude needs an API key because Claude Free, Pro and Max logins can't be used in other apps.</T>
      </ScrollView>
    </View>
  );
}

function ClaudeControls() {
  const [isAdding, setAdding] = useState(false);
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState<string>();

  if (isWebPreview) return <T size={13} tone={color.soft}>Add your key in the phone app. This web preview can't reach Claude.</T>;
  if (app.claudeKey) {
    return (
      <>
        <T size={13} tone={color.soft}>Key saved · ••••{app.claudeKey.slice(-4)}</T>
        <View style={styles.row}>
          {app.ai.provider !== 'claude' && <Button small label="Use Claude" onPress={() => app.choose({ provider: 'claude' })} style={{ flex: 1 }} />}
          <Button small label="Remove key" finish="graphite" onPress={() => void app.removeClaude()} style={{ flex: 1 }} />
        </View>
      </>
    );
  }
  if (!isAdding) return <Button small label="Add Claude API key" finish="graphite" onPress={() => setAdding(true)} />;

  const saveKey = async () => {
    const trimmed = key.trim();
    if (!trimmed.startsWith('sk-ant-')) return setProblem('Claude API keys start with sk-ant-.');
    try {
      await app.connectClaude(trimmed);
    } catch {
      setProblem("The key couldn't be saved on this phone.");
    }
  };
  return (
    <>
      <Field label="Claude API key" value={key} onChangeText={(text) => { setKey(text); setProblem(undefined); }} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" />
      {problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      <Button small label="Save key" disabled={!key.trim()} onPress={() => void saveKey()} />
    </>
  );
}

function Option({ mark, name, detail, isActive, children }: { mark: string; name: string; detail: string; isActive: boolean; children?: ReactNode }) {
  return (
    <View style={{ padding: 14, gap: 10, borderRadius: 18, borderWidth: 1.5, borderColor: isActive ? color.bright : color.line, backgroundColor: color.panel }}>
      <View style={[styles.row, { gap: 12 }]}>
        <View aria-hidden style={[styles.center, { width: 42, height: 42, borderRadius: 12, overflow: 'hidden' }]}>
          <Metal finish={isActive ? 'silver' : 'graphite'} />
          <Title size={16} tone={isActive ? color.ink : color.white}>{mark}</Title>
        </View>
        <View style={{ flex: 1 }}>
          <T bold size={16}>{name}</T>
          <T size={13} tone={color.muted}>{detail}</T>
        </View>
        {isActive && <T bold size={12} tone={color.ink} style={{ backgroundColor: color.bright, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 3 }}>Active</T>}
      </View>
      {children}
    </View>
  );
}
