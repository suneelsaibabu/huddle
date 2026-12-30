// React Native's Modal, except in a web browser: there the app is a column in the middle of the window (App.tsx), and a
// full-screen page or sheet stays inside that column instead of stretching across the whole browser.
import type { ComponentProps } from 'react';
import { Modal as NativeModal, Platform, View } from 'react-native';
import { webWidth } from './screenSize.ts';

export function Modal({ children, ...props }: ComponentProps<typeof NativeModal>) {
  if (Platform.OS !== 'web') return <NativeModal {...props}>{children}</NativeModal>;
  return (
    <NativeModal {...props}>
      {/* A full page is black on both sides of the column, like the rest of the app; a sheet keeps the dim behind it. */}
      <View style={{ flex: 1, backgroundColor: props.transparent ? 'transparent' : '#000000' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: webWidth, alignSelf: 'center' }}>{children}</View>
      </View>
    </NativeModal>
  );
}
