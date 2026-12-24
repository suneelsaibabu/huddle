import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { dataRights, dataSources, usualRights, type BusinessData as Data, type DataRight } from '../core/directory.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Choice, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Chips, Section } from './BusinessAccount.tsx';

/** Where a business links its system and picks what its AI may read and do. The connection is a sample. */
export function BusinessData() {
  const insets = useSafeAreaInsets();
  const account = app.businessAccount!;
  const { data } = account;
  const [source, setSource] = useState<Data['source']>();
  const keep = (value?: Data) => app.setBusinessAccount({ ...account, data: value });
  const toggle = (right: DataRight, isAllowed: boolean) =>
    data && keep({ ...data, allowed: isAllowed ? [...data.allowed, right] : data.allowed.filter((item) => item !== right) });
  const rights = (names: readonly DataRight[]) => names.map((right) => (
    <Choice key={right} label={t(right)} value={!!data?.allowed.includes(right)} onChange={(value) => toggle(right, value)} />
  ));

  return (
    <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ connectsBusinessData: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Connect your data')}</Title></View>
      </View>
      {!data ? (
        <>
          <T size={14} tone={color.muted}>{t('Huddle finds a customer’s records by their phone number. AI uses only that customer’s records to answer them.')}</T>
          <T bold size={13} tone={color.muted}>{t('Where is your data?')}</T>
          <Chips options={dataSources} chosen={source} onChoose={setSource} />
          <T size={13} tone={color.muted}>{t('Test version: this connects made-up records, not your real system.')}</T>
          <Button label="Connect sample data" disabled={!source} onPress={() => source && keep({ source, allowed: usualRights })} />
        </>
      ) : (
        <>
          <Section title={t('{source}: sample connected', { source: t(data.source) })}>
            <T size={13} tone={color.muted}>{t('Test version: this connects made-up records, not your real system.')}</T>
            <Button small label="Disconnect" finish="graphite" onPress={() => keep(undefined)} />
          </Section>
          <Section title={t('AI may read')}>{rights(dataRights.reads)}</Section>
          <Section title={t('AI may do')}>
            {rights(dataRights.does)}
            <T size={13} tone={color.muted}>{t('Anything turned off goes to your people.')}</T>
          </Section>
          <Section title={t('Always on')}>
            <Rule text={t('Customers confirm who they are before AI shows their records.')} />
            <Rule text={t('AI asks the customer before it books, changes or charges anything.')} />
          </Section>
        </>
      )}
    </ScrollView>
  );
}

const Rule = ({ text }: { text: string }) => (
  <View style={styles.row}><Icon name="lock" size={16} color={color.soft} /><T size={14} tone={color.soft} style={{ flex: 1 }}>{text}</T></View>
);
