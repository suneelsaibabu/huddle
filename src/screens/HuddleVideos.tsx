import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { videoSource } from '../adVideos.ts';
import { app } from '../appModel.ts';
import type { Ad } from '../core/ads.ts';
import { t } from '../core/language.ts';
import { RoundButton, T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { SponsoredCard, cardAspect } from './Ads.tsx';
import { Pager } from './Pager.tsx';

/** The Huddle spot on Status: video ads that businesses pay for. Only the one on screen plays, and it starts without sound. */
export function HuddleVideos() {
  const [index, setIndex] = useState(0);
  const [turns, setTurns] = useState(0);
  const { videoAds } = app;
  return (
    <View style={{ gap: 12 }}>
      {/* When a video ends the next one slides in and plays, one after another; a single video plays again. */}
      <Pager onPage={setIndex} turns={turns} pages={videoAds.map((shown, i) => ({
        id: shown.ad.id,
        content: <SponsoredCard shown={shown} video={<AdVideo ad={shown.ad} isShown={i === index} onEnd={videoAds.length > 1 ? () => setTurns((count) => count + 1) : undefined} />} />,
      }))} />
      {!videoAds.length && <T tone={color.muted}>{t('No videos right now.')}</T>}
    </View>
  );
}

export function AdVideo({ ad, isShown = true, onEnd }: { ad: Pick<Ad, 'video' | 'isMine'>; isShown?: boolean; /** Plays once and calls this at its end, instead of looping. */ onEnd?: () => void }) {
  const [isPaused, setPaused] = useState(false);
  const [isMuted, setMuted] = useState(true);
  const player = useVideoPlayer(videoSource(ad), (made) => { made.loop = !onEnd; made.muted = true; });
  useEffect(() => { player.loop = !onEnd; }, [player, onEnd]);
  // The next one plays from its start when it comes back round.
  useEffect(() => { if (!isShown) player.currentTime = 0; }, [player, isShown]);
  useEffect(() => {
    if (!onEnd) return;
    const ended = player.addListener('playToEnd', () => { if (isShown) onEnd(); });
    return () => ended.remove();
  }, [player, onEnd, isShown]);
  const plays = isShown && !isPaused;
  useEffect(() => { if (plays) player.play(); else player.pause(); }, [player, plays]);
  useEffect(() => { player.muted = isMuted || !isShown; }, [player, isMuted, isShown]);
  return (
    <View style={{ width: '100%', aspectRatio: cardAspect, borderRadius: 14, overflow: 'hidden', backgroundColor: color.field }}>
      <VideoView player={player} contentFit="cover" nativeControls={false} playsInline style={{ width: '100%', height: '100%' }} />
      <View style={{ position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', gap: 8 }}>
        <RoundButton icon={isPaused ? 'play' : 'pause'} label={isPaused ? 'Play video' : 'Pause video'} onPress={() => setPaused(!isPaused)} />
        <RoundButton icon={isMuted ? 'speakerOff' : 'speaker'} label={isMuted ? 'Turn sound on' : 'Turn sound off'} onPress={() => setMuted(!isMuted)} />
      </View>
    </View>
  );
}
