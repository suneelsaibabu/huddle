import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Policy, type PolicyPage } from './Policy.tsx';
import { ForgetCineChat } from './Live.tsx';
import { DeleteAccount } from './DeleteAccount.tsx';
import { HomeCountry } from './HomeCountry.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { isWebPreview } from '../storage.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Button, Choice, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AdChoicesBox } from './Ads.tsx';
import { MoreLanguages } from './LanguagePicker.tsx';
import { BlockedList } from './BlockedList.tsx';

const facts = () => [
  'Your friend sees AI results only when you tap Share or send @AI in the chat.',
  app.aiServer ? 'Huddle AI answers simple requests on this phone. Other questions go through Huddle’s server to Claude, made by Anthropic, with up to 12 recent messages if the first AI switch above is on.'
    : 'Huddle AI runs on this phone. Your questions don’t leave it.',
  ...(app.aiServer ? ['For news on Status, Claude gets your topics, language and country, and searches the web. It isn’t told who you are.', 'When you ask for places, Google gets what you look for and your rough area.', 'When you ask for events, Ticketmaster gets what you look for, the dates and your rough area.', 'When you message a sample business, its system gets your phone number, and Claude reads only your own bookings, orders and refunds. Claude doesn’t get your number.'] : []),
  "Speech and address lookup use your phone's own services, which may send data to Apple or Google.",
  'Uber gets a pickup and drop-off only when you open it from an approved ride.',
  'Live ride sharing sends your friend the distance and time left, not your exact location.',
  'Your profile, posts and privacy choices are saved on this phone. Signing out deletes them.',
];

export function Settings() {
  const insets = useSafeAreaInsets();
  const [reading, setReading] = useState<PolicyPage>();
  const [isForgetting, setForgetting] = useState(false);
  const [showsBlocked, setShowsBlocked] = useState(false);
  const [isDeleting, setDeleting] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <View style={[styles.row, { gap: 12, paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 8 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsSettings: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Privacy and settings')}</Title></View>
      </View>
      <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        <Heading text="Your Huddle profile" />
        <View style={[styles.box, { paddingVertical: 4 }]}>
          <PolicyRow label="Profile, followers and who can see it" onPress={() => app.set({ showsSettings: false, tab: 'live', livePage: 'me' })} />
          <PolicyRow label="Blocked" onPress={() => setShowsBlocked(true)} />
        </View>

        <Heading text="Language" />
        <MoreLanguages />

        <Heading text="Country" />
        <HomeCountry chosen={app.prices} onChoose={(country) => app.setCountry(country.id)} />
        <T size={13} tone={color.muted}>{t('Huddle Plus, search packs and top-ups are priced for {country}, the country you signed up in, even when you travel or change this.', { country: app.prices.name })}</T>

        <Heading text="Huddle AI" />
        <AIControls />

        <Heading text="Chats" />
        <View style={[styles.box, { paddingVertical: 4 }]}>
          <Choice label={t('Show messages in the chat list')} about={t("Shows the last message under each chat's name. Off hides it, for privacy.")} value={!app.hidesPreviews} onChange={(isShown) => app.setHidesPreviews(!isShown)} />
          <Choice label={t('Translate messages into my language')} about={t("Friends' messages in another language show in yours.")} value={app.translatesChats} onChange={(isOn) => app.setTranslatesChats(isOn)} />
          <Choice label={t('My messages on the left')} about={t("Puts your own messages on the left side instead of the right.")} value={app.myMessagesLeft} onChange={(isOn) => app.setMyMessagesLeft(isOn)} />
          <Choice isLast label={t('Drawings behind messages')} about={t("Light drawings in the chat background.")} value={app.chatDoodles} onChange={(isOn) => app.setChatDoodles(isOn)} />
        </View>

        <Heading text="Reviews" />
        <View style={[styles.box, { gap: 4, paddingVertical: 4, paddingBottom: 12 }]}>
          <Choice label={t('Help improve Reviews')} value={app.helpsReviews} onChange={(helpsReviews) => app.choose({ helpsReviews })} />
          <T size={12} tone={color.muted}>{t('Counts which deals and products are shown, opened, tapped to buy and shared, with no name or number, so stores can be asked to show more. Only totals are ever shared with companies, never anything about you.')}</T>
        </View>

        <Heading text="Privacy" />
        <View style={[styles.box, { gap: 4, paddingVertical: 4, paddingBottom: 12 }]}>
          <Choice label={t('Help improve Huddle')} value={app.helpsHuddle} onChange={(helpsHuddle) => app.choose({ helpsHuddle })} />
          {!!app.friends?.hasPhone && <Choice label={t('Let contacts find me on Huddle')} about={t("People who have your number can see you're on Huddle.")} value={app.friends.isFindable !== false}
            onChange={(findable) => void app.aiServer?.setFindable(findable).then((next) => app.setFriends(next)).catch(() => {})} />}
          <T size={12} tone={color.muted}>{t('Counts how often parts of Huddle are used, like chats, Live and Reviews, with no name, number, messages or places. Only totals are kept, so Huddle knows what to improve.')}</T>
        </View>

        <Heading text="Ads on Status" />
        <AdChoicesBox />

        <Heading text="Permissions" />
        <View style={[styles.box, { gap: 12 }]}>
          <Permission icon="pin" text="Location: only for places near you and when you share your location" />
          <Permission icon="mic" text="Microphone: only while you speak to type, talk to AI or record a voice note" />
          {!isWebPreview && <Button small label="Open phone settings" finish="graphite" onPress={() => void Linking.openSettings().catch(() => {})} />}
        </View>

        <Heading text="Where your information goes" />
        <View style={[styles.box, { gap: 10 }]}>
          {facts().map((fact) => <T key={fact} size={14} tone={color.soft}>{t(fact)}</T>)}
          <T bold size={14}>{t("Test version: chats with real friends aren't encrypted yet, so don't send anything sensitive.")}</T>
        </View>
        <View style={[styles.box, { paddingVertical: 4 }]}>
          <PolicyRow label="Privacy policy" onPress={() => setReading('privacy')} />
          <PolicyRow label="Community rules" onPress={() => setReading('rules')} />
          <PolicyRow label="Terms of use" onPress={() => void Linking.openURL('https://huddlechat.org/terms')} />
          <PolicyRow label="Help and support" onPress={() => void Linking.openURL('https://huddlechat.org/support')} />
          <PolicyRow label="Email support" onPress={() => void Linking.openURL('mailto:support@huddlechat.org?subject=Huddle%20help')} />
          <PolicyRow label="Delete my CineChat data" onPress={() => setForgetting(true)} />
        </View>
        {/* Last on the page, in red, as Apple asks: deletes the whole account. */}
        <Pressable role="button" onPress={() => setDeleting(true)}
          style={({ pressed }) => [styles.box, styles.row, { minHeight: 50, paddingVertical: 4, gap: 10, opacity: pressed ? 0.6 : 1, marginTop: 8 }]}>
          <Icon name="trash" size={17} color={color.dangerText} />
          <T bold size={15} tone={color.dangerText} style={{ flex: 1 }}>{t('Delete account')}</T>
          <Icon name="next" size={15} color={color.muted} />
        </Pressable>
        {isDeleting && <DeleteAccount close={() => setDeleting(false)} />}
        {isForgetting && <ForgetCineChat close={() => setForgetting(false)} />}
        {showsBlocked && <BlockedList close={() => setShowsBlocked(false)} />}
        {!!reading && <Policy page={reading} close={() => setReading(undefined)} />}
      </ScrollView>
    </View>
  );
}

function AIControls() {
  return (
    <View style={[styles.box, { paddingVertical: 4 }]}>
      <Choice label={t('Read recent messages when you ask')} about={t("When you ask AI about a chat, it can read the last messages to answer.")} value={app.readsChats} onChange={(readsChats) => app.choose({ readsChats })} />
      <Choice label={t('Private reply and spelling ideas')} about={t("AI suggests replies and fixes spelling. Only you see them.")} value={app.ai.privateIdeas} onChange={(privateIdeas) => app.choose({ privateIdeas })} />
      <View style={[styles.row, { minHeight: 48 }]}>
        <T size={14} style={{ flex: 1 }}>{t('Book or pay')}</T>
        <Icon name="lock" size={13} color={color.soft} />
        <T bold size={12} tone={color.soft} style={{ flexShrink: 1 }}>{t('Always asks you first')}</T>
      </View>
    </View>
  );
}

const Heading = ({ text }: { text: string }) => <T bold size={13} tone={color.muted} style={{ marginTop: 6 }}>{t(text)}</T>;

const Permission = ({ icon, text }: { icon: IconName; text: string }) => (
  <View style={styles.row}><Icon name={icon} size={18} color={color.soft} /><T size={14} style={{ flex: 1 }}>{t(text)}</T></View>
);

function PolicyRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable role="link" onPress={onPress} style={({ pressed }) => [styles.row, { minHeight: 48, paddingHorizontal: 12, gap: 10, opacity: pressed ? 0.6 : 1 }]}>
      <T size={15} style={{ flex: 1 }}>{t(label)}</T>
      <Icon name="next" size={15} color={color.muted} />
    </Pressable>
  );
}
