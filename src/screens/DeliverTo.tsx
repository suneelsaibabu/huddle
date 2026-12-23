import { useState } from 'react';
import { View } from 'react-native';
import { findCountry, regionIn } from '../core/countries.ts';
import { t } from '../core/language.ts';
import { placeLength } from '../core/rides.ts';
import { needsAddress, type FoodCard } from '../core/room.ts';
import { Button, Field, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { CountryPicker } from './CountryPicker.tsx';
import type { CardPerson } from './HandOff.tsx';

/** Who gets the food and where. It can be anyone, in any country, until the order is placed. */
export function DeliverTo({ session, card, canEdit }: { session: CardPerson; card: FoodCard; canEdit: boolean }) {
  const { to } = card;
  const [isEditing, setEditing] = useState(needsAddress(card));
  const [name, setName] = useState(to?.name ?? '');
  const [address, setAddress] = useState(to?.address ?? '');
  const [chosen, setRegion] = useState(to?.region);
  const region = chosen ?? regionIn(address);
  if (!canEdit || !isEditing) {
    if (!to && !canEdit) return null;
    return (
      <View style={[styles.row, { minHeight: 36 }]}>
        <View style={{ flex: 1 }}>
          <T bold size={14}>{t('Deliver to {who}', { who: to?.name || t(card.openedBy === session.me ? 'you' : session.nameOf(card.openedBy)) })}</T>
          {to && <T size={13} tone={color.soft}>{[to.address, t(findCountry(to.region)?.name ?? '')].filter(Boolean).join(' · ')}</T>}
        </View>
        {canEdit && <PlainButton label="Change who gets it" text="Edit" tone={color.soft} onPress={() => setEditing(true)} style={{ marginVertical: -6 }} />}
      </View>
    );
  }
  return (
    <View style={[styles.box, { gap: 8 }]}>
      <Field label="Who is it for?" placeholder="Who is it for? (blank: you)" value={name} onChangeText={setName} maxLength={40} />
      <Field label="Delivery address" placeholder="Delivery address, with the city" value={address} onChangeText={setAddress} maxLength={placeLength} />
      <CountryPicker value={region} onChange={setRegion} />
      <Button small label="Save" disabled={!!name.trim() && !address.trim()}
        onPress={() => { void session.perform({ type: 'setDeliverTo', cardID: card.id, to: { name, address, region } }); setEditing(false); }} />
    </View>
  );
}
