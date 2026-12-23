import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { Button } from '../ui/kit.tsx';
import { SendTo } from './SendTo.tsx';

/** Sends a booking to the person it's for: in one tap when they're a friend here, or to anyone else through another app. */
export function SendDetails({ to, label, send, message }: { to?: string; label: string; send: (session: ChatSession) => void; message: () => string }) {
  const friend = to ? app.sessions.find((session) => session.friend && session.friendName.toLowerCase() === to.toLowerCase()) : undefined;
  const pick = (session: ChatSession) => { send(session); app.openChat(session, true); };
  return (
    <>
      {friend && <Button small icon="send" label={t('Send to {who}', { who: friend.friendName })} onPress={() => pick(friend)} />}
      <SendTo label={friend ? 'Send to someone else' : label} icon="share" isQuiet={!!friend} pick={pick} message={message} />
    </>
  );
}
