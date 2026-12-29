import { t } from '../core/language.ts';
import { useState } from 'react';
import { money } from '../core/catalog.ts';
import { referralCreditCents } from '../core/referral.ts';
import { Invite } from './Invite.tsx';
import { SavedDates } from './SavedDates.tsx';
import { Pressable, View } from 'react-native';
import { pickProfilePhoto } from '../postMedia.ts';
import { app } from '../appModel.ts';
import { AIMeter } from '../ui/AIMeter.tsx';
import { isWebPreview } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, Page, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function You() {
  const [isInviting, setInviting] = useState(false);
  const [showsDates, setShowsDates] = useState(false);
  const [server, setServer] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isLeaving, setLeaving] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string>();
  const changePhoto = async () => {
    setPhotoProblem(undefined);
    const picked = await pickProfilePhoto();
    if (!picked) return;
    if ('problem' in picked) setPhotoProblem(picked.problem);
    else app.setProfilePhoto(picked.file);
  };

  return (
    <Page title="You">
      <View style={[styles.row, { gap: 12 }]}>
        <Pressable role="button" accessibilityLabel={t(app.profile?.photo ? 'Change your profile picture' : 'Add a profile picture')} onPress={() => void changePhoto()}>
          <Avatar name={app.profile?.name ?? ''} isMe size={64} />
          <View style={[styles.center, { position: 'absolute', right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: color.white, borderWidth: 2, borderColor: color.black }]}>
            <Icon name={app.profile?.photo ? 'image' : 'plus'} size={12} color={color.ink} />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <T bold size={17}>{app.profile?.name}</T>
          <T size={13} tone={color.muted}>{app.profile?.phone}</T>
          <View style={[styles.row, { gap: 14, marginTop: 4 }]}>
            <PlainButton text={app.profile?.photo ? 'Change picture' : 'Add a picture'} label={app.profile?.photo ? 'Change picture' : 'Add a picture'} tone={color.bright} onPress={() => void changePhoto()} />
            {!!app.profile?.photo && <PlainButton text="Remove" label="Remove picture" tone={color.muted} onPress={() => app.setProfilePhoto(undefined)} />}
          </View>
        </View>
      </View>
      {!!photoProblem && <T size={13} tone={color.dangerText}>{t(photoProblem)}</T>}
      {/* The same profile people see in CineChat, Live and Dating: about, interests, followers and who can see it. */}
      <Pressable role="button" onPress={() => app.set({ tab: 'live', livePage: 'me' })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="person" size={18} />
        <View style={{ flex: 1 }}>
          <T bold size={16}>{t('Your Huddle profile')}</T>
          <T size={12} tone={color.muted}>{t('About, interests, followers and who can see it')}</T>
        </View>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>
      {/* What's left, in answers and web searches, never in money. */}
      <Pressable role="button" onPress={() => app.set({ showsPlans: true })} style={[styles.box, { padding: 14, gap: 12 }]}>
        <View style={styles.row}>
          <Icon name="sparkle" size={18} />
          <T bold size={16} style={{ flex: 1, marginLeft: 8 }}>Huddle AI</T>
          <T size={13} tone={color.muted}>{t(app.aiUse.plus ? 'Huddle Plus' : 'Free')}</T>
          <Icon name="next" size={16} color={color.faint} />
        </View>
        <AIMeter />
      </Pressable>

      <Pressable role="button" onPress={() => app.openBookings()} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="ticket" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('My bookings')}</T>
        <T tone={color.muted}>{app.bookings.all.filter((booking) => booking.status === 'upcoming' && booking.startsAt > Date.now()).length || ''}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      <Pressable role="button" onPress={() => setInviting(true)} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="together" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Invite friends')}</T>
        <T tone={color.muted}>{app.referral.creditCents ? money(app.referral.creditCents) : t('Get {credit}', { credit: money(referralCreditCents) })}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>
      {isInviting && <Invite close={() => setInviting(false)} />}
      <Pressable role="button" onPress={() => setShowsDates(true)} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="heart" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Saved dates and wishes')}</T>
        <T tone={color.muted}>{app.savedDates.length || ''}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>
      {showsDates && <SavedDates close={() => setShowsDates(false)} />}

      <Pressable role="button" onPress={() => app.set({ showsSettings: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="lock" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Privacy and settings')}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      {/* The only way in for people without a business account. Everywhere else they see just the ads. */}
      <Pressable role="button" onPress={() => app.set({ showsBusinessAccount: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="store" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{app.businessAccount ? 'Huddle for Business' : t('Have a business?')}</T>
        {app.businessAccount && <T tone={color.muted} numberOfLines={1} style={{ maxWidth: 110 }}>{app.businessAccount.name}</T>}
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      {/* Staff answer customers for a business they work for, once its owner allows them. */}
      <Pressable role="button" onPress={() => app.set({ showsWork: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="person" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Work for a business')}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      <T bold size={13} tone={color.muted}>{t('Chat with a real friend')}</T>
      {isWebPreview ? (
        <T size={14} tone={color.muted}>{t('This works in the phone app, not in this web preview. Try the chat with Alex instead.')}</T>
      ) : app.liveRoom ? (
        <>
          <T>Room “{app.liveRoom.code}” on {app.liveRoom.server}</T>
          <Button label="Leave room" finish="graphite" onPress={() => app.leaveRoom()} />
        </>
      ) : (
        <>
          <T size={13} tone={color.muted}>Start the chat server on your computer, then enter its address and the same room code on both phones. For testing only: anyone with the code can join.</T>
          <Field label="Server address" placeholder="http://192.168.1.20:8787" value={server} onChangeText={setServer} keyboardType="url" autoCapitalize="none" autoCorrect={false} />
          <Field label="Room code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
          {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
          <Button label="Join room" onPress={() => setProblem(app.joinRoom(server, code))} />
        </>
      )}

      {isLeaving ? (
        <View style={[styles.box, { gap: 10 }]}>
          <T size={14}>Sign out? This removes your profile from this {isWebPreview ? 'browser' : 'phone'}.</T>
          <View style={styles.row}>
            <Button small label="Sign out" onPress={() => void app.signOut()} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setLeaving(false)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : <PlainButton label="Sign out" text="Sign out" tone={color.dangerText} onPress={() => setLeaving(true)} />}
    </Page>
  );
}
