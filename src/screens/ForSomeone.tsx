import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { countryOf } from '../core/aiLimit.ts';
import { findCountry, regionIn, type Region } from '../core/countries.ts';
import { t } from '../core/language.ts';
import { placeLength } from '../core/rides.ts';
import { Button, Field, Metal, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { CountryPicker } from './CountryPicker.tsx';
import { Sheet } from './Sheet.tsx';

/** A quick way to book a ride or order food for anyone, anywhere. Places used before fill themselves in. */
export function ForSomeone({ kind, close }: { kind: 'ride' | 'food'; close: () => void }) {
  const isRide = kind === 'ride';
  const [name, setName] = useState('');
  const [home, setHome] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [chosen, setRegion] = useState<Region>();
  const region = chosen ?? regionIn(`${home} ${dropoff}`) ?? findCountry(countryOf(app.profile?.phone)?.id)?.id;
  const friends = app.sessions.filter((session) => session.friend).map((session) => session.friendName);
  const people = [...new Set([...Object.keys(app.savedPlaces), t('Mom'), t('Dad'), ...friends])];
  const pick = (person: string) => {
    setName(person);
    const saved = app.savedPlaces[person];
    if (!saved) return;
    setHome(saved.home);
    setDropoff(saved.dropoff ?? '');
    setRegion(saved.region);
  };
  const isReady = !!name.trim() && !!home.trim() && (!isRide || !!dropoff.trim());
  const go = () => {
    const [who, address, place] = [name.trim(), home.trim(), dropoff.trim()];
    app.savePlace(who, { home: address, region, ...(isRide ? { dropoff: place } : {}) });
    if (isRide) app.aiChat.startRide(t('Ride for {who}', { who }), { pickup: address, dropoff: place, rider: who, region });
    else app.aiChat.startFood(t('Food for {who}', { who }), { name: who, address, region });
    close();
  };
  return (
    <Sheet title={isRide ? 'Ride for someone' : 'Food for someone'} close={close}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {people.map((person) => (
          <Pressable key={person} role="button" aria-selected={person === name} onPress={() => pick(person)} style={styles.chip}>
            {person === name && <Metal finish="silver" />}
            <T bold size={13} tone={person === name ? color.ink : color.soft}>{person}</T>
          </Pressable>
        ))}
      </View>
      <Field label="Who is it for?" placeholder="Or type a name" value={name} onChangeText={setName} maxLength={40} />
      <Field label={isRide ? 'Pickup address' : 'Delivery address'} placeholder={isRide ? 'Pickup address, with the city' : 'Delivery address, with the city'} value={home} onChangeText={setHome} maxLength={placeLength} />
      {isRide && <Field label="Drop-off address" placeholder="Where to?" value={dropoff} onChangeText={setDropoff} maxLength={placeLength} />}
      <CountryPicker value={region} onChange={setRegion} />
      <Button label={isRide ? 'Show rides' : 'Choose food'} disabled={!isReady} onPress={go} />
      <T size={12} tone={color.faint}>{t('Names and addresses stay on this phone, to fill in next time.')}</T>
    </Sheet>
  );
}
