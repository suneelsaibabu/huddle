import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import type { BusinessInfo } from '../core/business.ts';
import { t } from '../core/language.ts';
import { fold } from '../core/understand.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { BusinessRow, LocationCard } from './Business.tsx';
import { nearbyListings, samplePoint, type Listing } from '../core/listing.ts';

/** By name, by type in English or the app's language, or by what it offers. */
export const isBusinessMatch = (info: BusinessInfo, query: string) =>
  fold([info.name, info.kind, t(info.kind), t(info.about, info.aboutValues), ...info.canHelp.map((item) => t(item))].join(' ')).includes(fold(query.trim()));

/** By name, or by something it lists: an item, a section or a deal. */
const isListingMatch = (listing: Listing, query: string) =>
  fold([listing.name, listing.kind, t(listing.kind), ...listing.items.flatMap((item) => [item.name, item.category ?? '']), ...listing.deals.map((deal) => deal.title)].join(' ')).includes(fold(query.trim()));

export function FindBusinesses() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  useEffect(() => { app.locate(); }, []);
  const found = app.businesses.filter((chat) => isBusinessMatch(chat.info, search));
  // The nearest location of each business, so a chain shows its closest store with that store's own hours and deals.
  const near = nearbyListings(app.listings.filter((listing) => isListingMatch(listing, search)), app.here ?? samplePoint).slice(0, 5);
  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ findsBusinesses: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Find businesses')}</Title></View>
      </View>
      <View style={[styles.row, { height: 46, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.field }]}>
        <Icon name="search" size={18} color={color.muted} />
        <TextInput accessibilityLabel={t('Search businesses')} placeholder={t('Name, or what you need, like burgers')} placeholderTextColor={color.faint} value={search} onChangeText={setSearch}
          keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, height: 44, color: color.white, fontSize: 16 }} />
      </View>
      {!!near.length && (
        <>
          <T bold size={13} tone={color.muted}>{t('Near you')}</T>
          <View style={[styles.box, { paddingHorizontal: 14, paddingVertical: 4 }]}>
            {near.map((match) => <LocationCard key={match.listingID} match={match} />)}
          </View>
          {app.hereIsSample && <T size={12} tone={color.faint}>{t('Distances from a sample spot in Austin, since these businesses are made up.')}</T>}
        </>
      )}
      <T bold size={13} tone={color.muted}>{t('All businesses')}</T>
      <View style={[styles.box, { paddingVertical: 4 }]}>
        {found.map((chat) => <BusinessRow key={chat.info.id} chat={chat} about={`${t(chat.info.kind)} · ${t(chat.info.about, chat.info.aboutValues)}`} />)}
        {!found.length && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 28 }}>{t('No businesses found')}</T>}
      </View>
      <T size={12} tone={color.faint}>{t('These businesses are made up, to show how it works.')}</T>
    </ScrollView>
  );
}
