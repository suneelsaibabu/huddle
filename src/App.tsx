import { Inbox, RealChat, RealPage, Work } from './screens/RealBusiness.tsx';
import { webWidth } from './ui/screenSize.ts';
import { Invite } from './screens/Invite.tsx';
import { PhotoEditorHost } from './screens/PhotoEditor.tsx';
import { inviteCodeIn } from './core/referral.ts';
import { MyBookings } from './screens/MyBookings.tsx';
import { t } from './core/language.ts';
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { BlurView } from 'expo-blur';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { BackHandler, Keyboard, Linking, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp, type Tab } from './appModel.ts';
import { CreateAd } from './screens/Ads.tsx';
import { AskAI } from './screens/AskAI.tsx';
import { AIPlans } from './screens/AIPlans.tsx';
import { BusinessChat, BusinessPage } from './screens/Business.tsx';
import { BusinessAccount } from './screens/BusinessAccount.tsx';
import { BusinessData } from './screens/BusinessData.tsx';
import { Groups } from './screens/Groups.tsx';
import { Reviews } from './screens/Reviews.tsx';
import { FindBusinesses } from './screens/FindBusinesses.tsx';
import { Call, Calls, IncomingCall } from './screens/Calls.tsx';
import { Chat } from './screens/Chat.tsx';
import { Chats } from './screens/Chats.tsx';
import { Settings } from './screens/Settings.tsx';
import { SignIn } from './screens/SignIn.tsx';
import { Status } from './screens/Status.tsx';
import { TalkBar } from './screens/TalkBar.tsx';
import { TopBar } from './screens/TopBar.tsx';
import { SwipeBack } from './ui/SwipeBack.tsx';
import { HostPlan } from './screens/HostPlan.tsx';
import { LiveConnect } from './screens/LiveConnect.tsx';
import { StarLive } from './screens/StarLive.tsx';
import { FollowingList, LiveAlertBanner, StarProfile } from './screens/LiveStars.tsx';
import { MyProfilePage } from './screens/People.tsx';
import { LiveApply } from './screens/LiveApply.tsx';
import { LiveCall } from './screens/LiveCall.tsx';
import { LivePlans } from './screens/LivePlans.tsx';
import { DatingDate, LiveDating } from './screens/LiveDating.tsx';
import { FileViewerHost } from './screens/FileViewer';
import { CineChat, Live, useLiveInbox } from './screens/Live.tsx';
import { You } from './screens/You.tsx';
import { GoLiveSetup } from './screens/GoLiveSetup.tsx';
import { Icon, type IconName } from './ui/icons.tsx';
import { T, TabBarSpace, scrollPageToTop, styles } from './ui/kit.tsx';
import { color } from './ui/theme.ts';
import { watchCrashes } from './crashes.tsx';
import { androidCalls, callLinkIn } from '../modules/huddle-calls/index.ts';

export default function App() {
  const [fontsLoaded, fontProblem] = useFonts({ SpaceGrotesk_700Bold });
  const { isLoaded } = useApp();
  useEffect(() => { void app.start(); const server = app.aiServer; if (server) watchCrashes((note) => server.reportCrash(note)); }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider style={{ backgroundColor: color.black }}>
      <StatusBar style="light" />
      {/* On a wide screen the web preview keeps a phone's width. */}
      <View style={{ flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? webWidth : undefined, alignSelf: 'center' }}>
        {isLoaded && (fontsLoaded || fontProblem) ? <Page /> : null}
      </View>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** The bar on top holds the language and AI, so the page under it starts below the phone's status bar. */
function Page() {
  const insets = useSafeAreaInsets();
  // A chat has its own AI button beside the message box, and the AI tab is already AI.
  const hasOwnAI = !app.isOverTabs && (app.tab === 'ai' || (app.tab === 'chats' && !!app.openSession));
  return (
    <>
      {/* The language is changed in one place only: the Chats list. */}
      {!app.showsPlans && <TopBar hidesAI={hasOwnAI} showsLanguage={!app.isOverTabs && app.tab === 'chats' && !app.openSession} />}
      <TalkBar />
      <FileViewerHost />
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}><EdgeBack><Screens /></EdgeBack></SafeAreaInsetsContext.Provider>
      {app.showsPlans && <AIPlans />}
    </>
  );
}

const tabs: { id: Tab; label: string; icon: IconName; Screen: () => React.ReactNode }[] = [
  { id: 'status', label: 'Status', icon: 'status', Screen: Status },
  { id: 'chats', label: 'Chats', icon: 'chats', Screen: Chats },
  { id: 'calls', label: 'Calls', icon: 'phone', Screen: Calls },
  { id: 'live', label: 'Live', icon: 'live', Screen: Live },
  { id: 'ai', label: 'AI', icon: 'sparkle', Screen: AskAI },
  { id: 'you', label: 'You', icon: 'person', Screen: You },
];

/** Android's back button closes whatever is on top. */
function goBack(): boolean {
  // A call with a friend never ends by going back: only by End call. Going back moves around the app under it.
  if (app.call && !app.call.friend) app.set({ call: undefined });
  else if (app.showsSettings) app.set({ showsSettings: false });
  else if (app.createsAd) app.set({ createsAd: false });
  else if (app.connectsBusinessData) app.set({ connectsBusinessData: false });
  else if (app.pageChatID) app.set({ pageChatID: undefined });
  else if (app.openPageID) app.set({ openPageID: undefined });
  else if (app.showsInbox) app.set({ showsInbox: false, inboxWho: undefined });
  else if (app.showsWork) app.set({ showsWork: false });
  else if (app.showsBusinessAccount) app.set({ showsBusinessAccount: false });
  else if (app.bookingCode) app.set({ bookingCode: undefined });
  else if (app.showsBookings) app.set({ showsBookings: false });
  else if (app.showsBusinessPage) app.set({ showsBusinessPage: false });
  else if (app.businessID) app.set({ businessID: undefined });
  else if (app.showsGroups) app.groupBack();
  else if (app.showsReviews) app.closeReviews();
  else if (app.findsBusinesses) app.set({ findsBusinesses: false });
  else if (app.livePage && app.tab === 'live') app.set(app.livePage === 'call' ? { livePage: app.liveCall?.kind === 'watch' ? undefined : app.liveCall?.kind === 'host' && app.liveCall.mode === 'group' ? undefined : 'connect', liveCall: undefined }
    : app.livePage === 'star' ? { livePage: app.liveStar?.from === 'stars' ? undefined : app.liveStar?.from, liveStar: undefined } : app.livePage === 'following' ? { livePage: undefined }
    : (app.livePage === 'plans' ? { livePage: app.plansFrom?.livePage, liveCall: app.plansFrom?.liveCall } : { livePage: app.livePage === 'date' ? 'dating' : undefined }));
  else if (app.openChatID) app.set({ openChatID: undefined });
  else if (app.showsArchived && app.tab === 'chats') app.set({ showsArchived: false, note: undefined });
  else if (app.profile && app.tab !== 'chats') app.set({ tab: 'chats' });
  else return false;
  return true;
}

/** The page open over a tab, if any, with a key that changes when another page opens. */
function openPage(): { key: string; view: ReactNode } | undefined {
  if (app.showsSettings) return { key: 'settings', view: <Settings /> };
  if (app.createsAd && app.businessAccount) return { key: 'ad', view: <CreateAd /> };
  if (app.connectsBusinessData && app.businessAccount) return { key: 'data', view: <BusinessData /> };
  // Opened from the business account, a found business or a business card: over whichever opened it.
  if (app.pageChatID) return { key: `real-chat-${app.pageChatID}`, view: <RealChat /> };
  if (app.openPageID) return { key: `real-${app.openPageID}`, view: <RealPage /> };
  if (app.showsInbox && (app.businessAccount || app.inboxWho)) return { key: 'inbox', view: <Inbox /> };
  if (app.showsWork) return { key: 'work', view: <Work /> };
  if (app.showsBusinessAccount) return { key: 'account', view: <BusinessAccount /> };
  if (app.showsBookings) return { key: 'bookings', view: <MyBookings /> };
  if (app.openBusiness) return app.showsBusinessPage ? { key: `page-${app.businessID}`, view: <BusinessPage chat={app.openBusiness} /> }
    : { key: `business-${app.businessID}`, view: <BusinessChat key={app.businessID} chat={app.openBusiness} /> };
  // Each page in Groups is its own, so a swipe right slides away just that page and shows the one before.
  if (app.showsGroups) return { key: `groups-${app.groupPages.length}-${JSON.stringify(app.groupPages.at(-1) ?? {})}`, view: <Groups /> };
  if (app.showsReviews) return { key: 'reviews', view: <Reviews /> };
  if (app.findsBusinesses) return { key: 'find', view: <FindBusinesses /> };
  if (app.livePage && app.tab === 'live') return { key: `live-${app.livePage}`, view: app.livePage === 'connect' ? <LiveConnect /> : app.livePage === 'stars' ? <StarLive /> : app.livePage === 'star' ? <StarProfile /> : app.livePage === 'following' ? <FollowingList /> : app.livePage === 'me' ? <MyProfilePage />
    : app.livePage === 'apply-connect' ? <LiveApply kind="connect" /> : app.livePage === 'apply-star' ? <LiveApply kind="star" /> : app.livePage === 'call' ? <LiveCall /> : app.livePage === 'plans' ? <LivePlans />
    : app.livePage === 'golive' ? <GoLiveSetup /> : app.livePage === 'host-plan' ? <HostPlan /> : app.livePage === 'dating' ? <LiveDating /> : app.livePage === 'date' ? <DatingDate /> : <CineChat /> };
  if (app.openSession && app.tab === 'chats') return { key: `chat-${app.openSession.id}`, view: <Chat session={app.openSession} /> };
  return undefined;
}

/** Only a swipe that starts this close to the left edge of the screen goes back, as on iPhone. */
const edge = 24;

/** Whether something is open over a tab, so a swipe from the left edge can close it, as in other iPhone apps. */
// Business setup, such as drawing a seat map, uses sideways drags, so there only the back arrow goes back: nothing is lost to a stray swipe.
// Pages opened over a tab slide away with SwipeBack. This is for what's left: a booking code, and the Archived list. A call never closes by a swipe.
const hasOpen = () => !app.call && !openPage() && (!!app.bookingCode || (app.showsArchived && app.tab === 'chats'));

/** Swiping right from the left edge of the screen goes back, the same as the back button. Swipes that start elsewhere are left to the page. */
function EdgeBack({ children }: { children: ReactNode }) {
  const [start] = useState({ x: Infinity });
  const [swipe] = useState(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: (event) => { start.x = event.nativeEvent.pageX; return false; },
    onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) => start.x < edge && dx > 12 && Math.abs(dx) > Math.abs(dy) * 2 && hasOpen(),
    onPanResponderRelease: (_event, { dx, vx }) => { if (dx > 70 || vx > 0.6) goBack(); },
    onPanResponderTerminationRequest: () => false,
  }));
  return <View style={{ flex: 1 }} {...swipe.panHandlers}>{children}</View>;
}

function Screens() {
  useApp();
  const insets = useSafeAreaInsets();
  const [barHeight, setBarHeight] = useState(0);
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, []);

  useLiveInbox();
  // An invite link opens Huddle with the friend's code ready in the Invite sheet.
  useEffect(() => {
    const take = (url?: string | null) => {
      // Android's call notification: the full-screen call shows it ringing; Answer answers it.
      const call = callLinkIn(url);
      if (call?.answer) { void app.answerFromNotification(call.answer); return; }
      if (call?.ring) { void app.checkRinging(); return; }
      const code = inviteCodeIn(url); if (code) app.set({ pendingInvite: code });
    };
    void Linking.getInitialURL().then(take, () => {});
    const subscription = Linking.addEventListener('url', ({ url }) => take(url));
    return () => subscription.remove();
  }, []);
  // Opened over the lock screen for a call: once no call is ringing or on, Huddle goes back behind the lock.
  const isOnCall = !!app.call || !!app.incomingCall;
  useEffect(() => { if (!isOnCall) { try { androidCalls?.showOverLock(false); } catch { /* an older build */ } } }, [isOnCall]);
  if (!app.profile) return <SignIn />;
  if (app.incomingCall && !app.call) return <IncomingCall call={app.incomingCall} />;
  const page = openPage();
  const { Screen } = tabs.find((tab) => tab.id === app.tab)!;
  // As in other chat apps, lists scroll on under a see-through bar. The AI tab keeps its message box above the bar instead.
  const isOver = app.tab !== 'ai';
  return (
    <View style={{ flex: 1 }}>
      <Frozen frozen={!!page}>
      <View style={{ flex: 1 }}><TabBarSpace.Provider value={isOver ? barHeight : 0}><Screen key={app.tab} /></TabBarSpace.Provider></View>
      {/* A floating, see-through bar, as in other chat apps: the open tab sits on a lighter pill. */}
      <View onLayout={({ nativeEvent }) => setBarHeight(nativeEvent.layout.height)}
        style={[{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: Math.max(insets.bottom - 4, 10) },
          isOver ? { position: 'absolute', left: 0, right: 0, bottom: 0 } : { backgroundColor: color.black }]}>
        <View role="tablist" style={{ flexDirection: 'row', padding: 5, borderRadius: 36, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255, 255, 255, 0.18)' }}>
          <BlurView intensity={60} tint="dark" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(28, 29, 33, 0.55)' }]} />
          {tabs.map((tab) => {
            const isActive = tab.id === app.tab;
            const tone = isActive ? color.accent : color.label2;
            return (
              <Pressable key={tab.id} role="tab" aria-selected={isActive} onPress={() => { // Tapping Chats, Status or Calls goes to the top of it, as in Instagram and WhatsApp.
                if (tab.id === 'status' || tab.id === 'chats' || tab.id === 'calls') scrollPageToTop({ status: 'Status', chats: 'Chats', calls: 'Calls' }[tab.id]); app.set({ tab: tab.id }); }}
                style={[styles.center, { flex: 1, minHeight: 52, gap: 2, borderRadius: 30 }, isActive && { backgroundColor: 'rgba(10, 132, 255, 0.16)' }]}>
                <View>
                  <Icon name={tab.icon} color={tone} />
                  {/* Missed calls since Calls was last opened. */}
                  {tab.id === 'calls' && app.tab !== 'calls' && app.missedCalls > 0 && (
                    <View style={[styles.center, { position: 'absolute', top: -4, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: color.danger }]}>
                      <T bold size={11}>{app.missedCalls}</T>
                    </View>
                  )}
                  {/* New chat requests in Live. */}
                  {tab.id === 'live' && !!app.liveInbox?.incoming.length && (
                    <View style={[styles.center, { position: 'absolute', top: -4, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: color.accent }]}>
                      <T bold size={11}>{app.liveInbox.incoming.length}</T>
                    </View>
                  )}
                </View>
                <T bold size={11} tone={tone}>{t(tab.label)}</T>
              </Pressable>
            );
          })}
        </View>
      </View>
      </Frozen>
      {/* A page opened over a tab, such as a chat or Settings, lies over the tab, which stays drawn underneath: swiping the page away from the left edge shows it, as in WhatsApp. */}
      {/* A live or a live call never closes by a swipe: only its own red button (or X) ends it, and drags on it (the song card) stay its own. */}
      {page && page.key === 'live-call' && <View style={StyleSheet.absoluteFill}>{page.view}</View>}
      {page && page.key !== 'live-call' && <View style={StyleSheet.absoluteFill}><SwipeBack key={page.key} close={goBack} edgeOnly={/^(data|reviews|business-|page-|groups-)/.test(page.key)}>{page.view}</SwipeBack></View>}
      {/* Someone with the bell on went live: a banner over any screen. */}
      <LiveAlertBanner />
      {!!app.pendingInvite && <Invite close={() => app.set({ pendingInvite: undefined })} />}
      <PhotoEditorHost />
      {/* A call lies over everything. Made small, it floats over the chats and can be dragged anywhere, as in WhatsApp. */}
      {!!app.call && <Call {...app.call} />}
    </View>
  );
}

/** Put away the keyboard; a plain function, so the UI thread can ask for it. */
function hideKeyboard() { Keyboard.dismiss(); }

/** While a page covers it, the tab underneath doesn't redraw on every change: it's only seen while the page is swiped away. */
const Frozen = memo(function Frozen({ children }: { frozen: boolean; children: ReactNode }) { return children; }, (_before, next) => next.frozen);
