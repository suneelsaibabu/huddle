import { useState } from 'react';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import type { IconName } from '../ui/icons.tsx';
import { Button } from '../ui/kit.tsx';

/** One button for the only friend, or one that lists the friends to pick from. */
export function FriendButtons({ label, friendLabel, icon, isQuiet, pick }: {
  label: string; /** With a blank for {who}. */ friendLabel: string; icon: IconName; isQuiet?: boolean; pick: (session: ChatSession) => void;
}) {
  const [isChoosing, setChoosing] = useState(false);
  const finish = isQuiet ? 'graphite' : 'silver';
  const friends = app.sessions.filter((session) => session.friend);
  if (friends.length > 1 && !isChoosing) return <Button small finish={finish} label={label} icon={icon} onPress={() => setChoosing(true)} />;
  return friends.map((session) => (
    <Button key={session.id} small finish={finish} icon={icon} label={t(friendLabel, { who: session.friendName })} onPress={() => pick(session)} />
  ));
}
