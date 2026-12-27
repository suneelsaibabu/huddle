// Following people who go live: one Follow button for stars and Live Connect providers, and the list of those
// followed who are live now, for the circles at the top of Live.
import { knownWallet } from './LivePlans.tsx';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { app, useApp } from '../appModel.ts';
import { followedLiveIDs, liveFollowID, type FollowedLive } from '../core/liveConnect.ts';
import { t } from '../core/language.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';

/** Tells Huddle's server who this phone follows now, so follower counts stay right. Nothing happens without it. */
export function sendFollows() {
  if (!serverURL || !app.aiServer) return;
  void talkFetch('live/followed', { method: 'POST', body: JSON.stringify({ ids: followedLiveIDs(app.follows) }) }).catch(() => {});
}

/** Follow, or Following, beside anyone who goes live: in Star Live, Live Connect, a call or their profile. */
export function FollowButton({ id, name }: { id: string; name: string }) {
  useApp();
  const isFollowing = app.follows.includes(liveFollowID(id));
  return (
    <Pressable role="button" accessibilityLabel={t(isFollowing ? 'Unfollow {name}' : 'Follow {name}', { name })} onPress={() => (!isFollowing && knownWallet()?.canFollow === false ? app.set({ livePage: 'plans', liveCall: undefined }) : (app.follow(liveFollowID(id), !isFollowing), sendFollows()))}
      style={({ pressed }) => [styles.row, { gap: 5, height: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1,
        borderColor: isFollowing ? color.edge : '#F5F5F7', backgroundColor: isFollowing ? (pressed ? '#262628' : color.surface) : (pressed ? '#C7C7CC' : '#F5F5F7') }]}>
      {isFollowing && <Icon name="check" size={13} color={color.soft} />}
      <T bold size={13} tone={isFollowing ? color.soft : '#000000'} style={{ lineHeight: 17 }}>{t(isFollowing ? 'Following' : 'Follow')}</T>
    </Pressable>
  );
}

/** Those followed who are live now, from any topic or Star Live, asked every 15 seconds. Empty without the server. */
export function useFollowedLive() {
  useApp();
  const [live, setLive] = useState<FollowedLive[]>([]);
  const ids = followedLiveIDs(app.follows).join(',');
  useEffect(() => {
    if (!serverURL || !app.aiServer || !ids) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('live/followed', { method: 'POST', body: JSON.stringify({ ids: ids.split(',') }) });
        if (response.ok && !isDone) setLive(((await response.json()) as { live: FollowedLive[] }).live ?? []);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 15_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [ids]);
  // Someone unfollowed leaves the circles at once, without waiting for the next look.
  return ids ? live.filter((one) => ids.split(',').includes(one.id)) : [];
}
