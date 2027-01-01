// Delete account, from Settings: says plainly what goes, then deletes it on Huddle's server and on this phone. Apple
// requires it. A page sheet, so it drags down to close.
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { BigButton } from './MovieTalk.tsx';

const goes = [
  'Your profile, name, photo and phone number',
  'Your messages and files in chats and groups, for everyone',
  'Your friends, friend requests and call history',
  'Your CineChat, Live and Find a friend profiles, followers and coins',
  'Everything Huddle saved on this phone',
];

export function DeleteAccount({ close }: { close: () => void }) {
  const [step, setStep] = useState<'read' | 'sure' | 'deleting'>('read');
  const [problem, setProblem] = useState<string>();
  const runsBusiness = !!app.businessAccount || app.otherBusinesses.length > 0;
  const remove = async () => {
    setStep('deleting');
    setProblem(undefined);
    const wrong = await app.deleteAccount();
    if (wrong) { setProblem(wrong); setStep('sure'); }
    // Done: the app is back at sign-in, and this sheet goes with Settings.
  };
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color.black }}>
          <View style={[styles.row, { paddingHorizontal: 16, paddingVertical: 10, gap: 12 }]}>
            <T bold size={20} style={{ flex: 1 }}>{t('Delete account')}</T>
            <Pressable role="button" accessibilityLabel={t('Close')} onPress={close} hitSlop={10}
              style={[styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2C2C2E' }]}>
              <Icon name="close" size={16} color={color.white} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 16 }}>
            <T bold size={17}>{t('This deletes, for good:')}</T>
            <View style={[styles.box, { gap: 10 }]}>
              {goes.map((line) => (
                <View key={line} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
                  <Icon name="trash" size={15} color={color.dangerText} />
                  <T size={15} style={{ flex: 1 }}>{t(line)}</T>
                </View>
              ))}
            </View>
            {runsBusiness && (
              <View style={[styles.box, { gap: 4, borderWidth: 1, borderColor: '#FF453A66' }]}>
                <T bold size={15}>{t('Your business goes too')}</T>
                <T size={14} tone={color.soft}>{t('Your business page, menu, deals, ads and customer chats are deleted, and running ads stop.')}</T>
              </View>
            )}
            <View style={[styles.box, { gap: 4 }]}>
              <T bold size={15}>{t('Paying for Huddle Plus?')}</T>
              <T size={14} tone={color.soft}>{t('Deleting your account doesn’t stop Apple charging you. Cancel it first in iPhone Settings → your name → Subscriptions.')}</T>
            </View>
            <T size={13} tone={color.muted}>{t('Copies other people saved themselves, such as screenshots, aren’t something Huddle can remove. Backups are cleared within 30 days. You can sign up again with the same number later, as a new account.')}</T>
            {!!problem && <T size={14} tone={color.dangerText}>{t(problem)}</T>}
            {step === 'read' ? (
              <BigButton icon="trash" label="Delete my account" onPress={() => setStep('sure')} />
            ) : (
              <View style={[styles.box, { gap: 12 }]}>
                <T bold size={16}>{t('Delete your account? This can’t be undone.')}</T>
                <BigButton icon="trash" label={step === 'deleting' ? 'Deleting…' : 'Delete'} disabled={step === 'deleting'} onPress={() => void remove()} />
                <BigButton icon="close" label="Cancel" quiet disabled={step === 'deleting'} onPress={() => setStep('read')} />
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
