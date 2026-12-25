// Real movies near the person: each with its theaters, that day's showtimes, the ticket page and a map.
import { Linking, Platform, Pressable, View } from 'react-native';
import { t } from '../core/language.ts';
import { mapLink, movieMessage, type LiveMovie, type LiveMovies } from '../core/liveMovies.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function LiveMoviesCard({ found, share, planTogether }: { found: LiveMovies; /** Sends one movie's times, such as to a friend. */ share?: (text: string) => void;
  /** Opens a plan in the chat so friends pick a showtime and book together. */ planTogether?: (movie: LiveMovie) => void }) {
  return (
    <View style={{ gap: 10 }}>
      <T size={12} tone={color.muted}>{t('Showtimes near {where} · {day} · from the web', { where: found.where, day: found.day })}</T>
      {found.movies.map((movie) => (
        <View key={movie.title} style={[styles.box, { padding: 12, gap: 8 }]}>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={16}>{movie.title}</T>
              {!!(movie.rating || movie.runtime) && <T size={12} tone={color.muted}>{[movie.rating, movie.runtime].filter(Boolean).join(' · ')}</T>}
            </View>
            {share && (
              <Pressable role="button" accessibilityLabel={t('Send {movie} to a friend', { movie: movie.title })} hitSlop={8} onPress={() => share(movieMessage(movie, found.day))}>
                <Icon name="share" size={18} color={color.soft} />
              </Pressable>
            )}
          </View>
          {!!movie.about && <T size={13} tone={color.soft} numberOfLines={2}>{movie.about}</T>}
          {planTogether && <Button small finish="silver" label="Book together" icon="ticket" hint={movie.title} onPress={() => planTogether(movie)} />}
          {movie.theaters.map((theater) => (
            <View key={theater.name} style={{ gap: 6, borderTopWidth: 1, borderColor: color.line, paddingTop: 8 }}>
              <View style={[styles.row, { gap: 8 }]}>
                <View style={{ flex: 1 }}>
                  <T bold size={14}>{theater.name}</T>
                  {!!theater.address && <T size={12} tone={color.muted}>{theater.address}</T>}
                </View>
                <Pressable role="link" accessibilityLabel={t('Map for {place}', { place: theater.name })} hitSlop={8}
                  onPress={() => void Linking.openURL(mapLink(theater.name, theater.address, Platform.OS === 'ios'))}>
                  <Icon name="pin" size={18} color={color.soft} />
                </Pressable>
              </View>
              <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
                {theater.times.map((time) => (
                  <Pressable key={time} role={theater.tickets ? 'link' : undefined} disabled={!theater.tickets} onPress={() => void Linking.openURL(theater.tickets)}
                    style={[styles.chip, { minHeight: 32 }]}>
                    <T bold size={13}>{time}</T>
                  </Pressable>
                ))}
                {!theater.times.length && theater.tickets && (
                  <Pressable role="link" onPress={() => void Linking.openURL(theater.tickets)} style={[styles.chip, { minHeight: 32 }]}><T bold size={13}>{t('See times')}</T></Pressable>
                )}
              </View>
            </View>
          ))}
        </View>
      ))}
      <T size={11} tone={color.faint}>{t('Tap a time to buy tickets on the theater’s site. Check times there before you go.')}</T>
    </View>
  );
}
