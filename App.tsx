import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Outfit_300Light,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
} from './utils/fonts';
import { HomeScreen } from './screens/HomeScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import * as Notifications from './utils/notifications';
import { DIGEST_READ_ACTION, speakDigestFromSource } from './utils/spokenDigest';
import {
  ensureWeatherAlertCategory,
  handleWeatherAlertAction,
} from './utils/fireAlertNotifications';
import './tasks/backgroundAlertTask';

// Hold the native launch screen until the app has something to show. Left on
// automatic hiding, it disappears on the first render, which is a blank navy
// view while the fonts load, so the launch flashed an empty screen.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App() {
  const [fontsLoaded] = useFonts({
    Outfit_300Light,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
  });
  const [contentReady, setContentReady] = useState(false);

  // Give the feed a moment to appear, then release the launch screen regardless:
  // a slow network (or a font that never resolves) must never strand the user here.
  useEffect(() => {
    const timer = setTimeout(() => {
      void SplashScreen.hideAsync();
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!fontsLoaded || !contentReady) return;
    void SplashScreen.hideAsync();
  }, [fontsLoaded, contentReady]);

  // Digest notification's "Read my forecast" action → speak the forecast aloud.
  // Weather-alert notifications carry "Snooze 1 h" / "Dismiss" buttons → snooze
  // extends that alert's cooldown, dismiss just acknowledges.
  // Unconditional hook: must sit ABOVE the fonts early return.
  useEffect(() => {
    void ensureWeatherAlertCategory();
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      if (response.actionIdentifier === DIGEST_READ_ACTION) {
        void speakDigestFromSource(response.notification.request.content.body ?? undefined);
      } else {
        handleWeatherAlertAction(
          response.actionIdentifier,
          response.notification.request.content.data,
          response.notification.request.identifier,
        );
      }
    });
    // Cold start: the app was launched by the action tap — recover the response.
    // The body is the offline fallback the action can still read aloud.
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      // Clear unconditionally: a stale response must never replay on a later launch.
      void Notifications.clearLastNotificationResponseAsync();
      if (response?.actionIdentifier === DIGEST_READ_ACTION) {
        void speakDigestFromSource(response.notification.request.content.body ?? undefined);
      } else if (response) {
        handleWeatherAlertAction(
          response.actionIdentifier,
          response.notification.request.content.data,
          response.notification.request.identifier,
        );
      }
    });
    return () => sub.remove();
  }, []);

  if (!fontsLoaded) {
    return <View style={styles.splash} />;
  }

  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <HomeScreen onReady={() => setContentReady(true)} />
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: '#0D1631',
  },
});
