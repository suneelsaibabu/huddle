// The privacy policy and CineChat's community rules. A DRAFT for Huddle's owner to review, ideally with a lawyer,
// before launch: it describes what this version of the app does, and must be kept true as the app changes.
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export type PolicyPage = 'privacy' | 'rules';
const updated = 'December 26, 2026';

type Section = { title: string; points: string[] };

const privacy: Section[] = [
  { title: 'What stays on your phone', points: [
    'Your profile: your name, phone number, country and photo. Your photo is never sent to Huddle’s server.',
    'Your chats, reviews, settings, and the people you hid or messages you reported in CineChat.',
  ] },
  { title: 'What goes through Huddle’s server', points: [
    'Private chats: messages, photos, voice notes and docs pass through the server to the person you’re chatting with. In this version the server keeps them in memory only, and they are lost when it restarts. They aren’t end-to-end encrypted yet, so don’t send anything sensitive.',
    'CineChat rooms, in the Live tab: what you write, your reactions and your profile name, shown to everyone in that room, and your name in the room’s “here now” list while you’re in it. Messages are deleted after 3 hours. A reported message is kept out of sight for up to 7 days so it can be checked, then deleted.',
    'CineChat private chats: they open only when the other person accepts your request. Only the two of you see them. A chat no one writes in for 30 days is deleted, with a notice in it 2 days before. People you block can’t send you requests, and an open chat with them closes.',
    'Reports in CineChat: a reported message is checked by AI (Anthropic) against the community rules. If it breaks them, it’s hidden and its writer can’t write in CineChat for 24 hours, or for a week if it happens again within 90 days. When AI isn’t sure, Huddle’s owner looks at the message, who wrote it and how often they were reported.',
    'A random pass made for your phone, so the server can count your daily AI use and know who wrote a CineChat message. In CineChat others see only an id made from it, never the pass.',
    'Bookings with a business: your name, phone number and what you booked, sent to that business so it can confirm.',
  ] },
  { title: 'AI and other services', points: [
    'When you ask Huddle AI, fix a message or get a summary, what you asked is sent through Huddle’s server to Anthropic, which makes the answer.',
    'Speaking to type uses your phone’s own speech recognition. If it isn’t available, the recording may be sent to OpenAI through Huddle’s server to be written out.',
    'Finding places, events and pictures uses services such as Google, Ticketmaster, The Movie Database and Wikipedia. They get the search, and an area near you when you allow location.',
    'GIFs come from GIPHY: what you type in the GIF search is sent to GIPHY through Huddle’s server, without your name or number. GIPHY’s servers show the GIFs you and others send.',
  ] },
  { title: 'Location', points: [
    'Only when you allow it: to find places near you, or to share your location with a friend you choose. Live sharing stops when its time ends or you tap Stop sharing.',
  ] },
  { title: 'What Huddle doesn’t do', points: [
    'Huddle never sells or shares your personal information, and doesn’t show your phone number to people in CineChat. It may share combined, anonymous numbers that can’t identify anyone, such as poll totals for a city.',
  ] },
  { title: 'Your choices', points: [
    'You can turn off location, the microphone and photos in your phone’s settings at any time.',
    'Deleting Huddle removes what it kept on your phone.',
  ] },
  { title: 'Deleting your information', points: [
    'CineChat: Settings › Delete my CineChat data removes your room messages, private chats and chat requests from the server at once. A message already reported stays held for its week, and a block stays for its time, so deleting can’t be used to get around them.',
    'Anything else on the server: write to [PRIVACY CONTACT EMAIL: to be added by Huddle’s owner before launch]. Say what you want deleted; we answer within 30 days.',
  ] },
];

const rules: Section[] = [
  { title: 'CineChat is for fans', points: [
    'Talk about films: what you watched, what you thought, what’s coming. Anyone signed in to Huddle can read the room.',
    'Ask someone to chat privately only if you have a reason to. Accept only people you want to talk to; you can decline or block anyone.',
  ] },
  { title: 'Be kind and safe', points: [
    'No hate, harassment, threats or bullying.',
    'No spam, ads, scams or links to pirated films.',
    'Don’t share anyone’s personal details: phone numbers, addresses, or photos of people without their OK.',
    'No sexual content, and nothing that puts children at risk.',
    'Warn before spoilers.',
  ] },
  { title: 'If something’s wrong', points: [
    'Hold a message to report it or hide that person, or block them from their profile. A message reported by three people is hidden for everyone.',
  ] },
];

/** The policy or the rules across the whole screen. */
export function Policy({ page, close }: { page: PolicyPage; close: () => void }) {
  const sections = page === 'privacy' ? privacy : rules;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: color.black }}>
        <View style={[styles.row, { paddingHorizontal: 16, paddingVertical: 10, gap: 12 }]}>
          <T bold size={20} style={{ flex: 1 }}>{t(page === 'privacy' ? 'Privacy policy' : 'Community rules')}</T>
          <Pressable role="button" accessibilityLabel={t('Close')} onPress={close} hitSlop={10}
            style={[styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2C2C2E' }]}>
            <Icon name="close" size={16} color={color.white} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 18 }}>
          {/* Until it's been reviewed, the page says so plainly. */}
          <View style={{ padding: 12, borderRadius: 14, backgroundColor: '#FF9F0A1F', borderWidth: 1, borderColor: '#FF9F0A66' }}>
            <T bold size={13} tone="#FFB340">{t('Draft · to be reviewed before launch')}</T>
            <T size={12} tone={color.soft}>{t('This describes how this test version of Huddle works. It isn’t legal advice yet.')}</T>
          </View>
          <T size={12} tone={color.muted}>{t('Last updated {date}', { date: updated })}</T>
          {sections.map((section) => (
            <View key={section.title} style={{ gap: 8 }}>
              <T bold size={16}>{t(section.title)}</T>
              {section.points.map((point) => (
                <View key={point} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
                  <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: color.muted }} />
                  <T size={14} tone={color.soft} style={{ flex: 1, lineHeight: 21 }}>{t(point)}</T>
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
