import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { FeedMeProvider } from '@/src/context/FeedMeContext';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

const FeedMeNavTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: '#3F7D63',
    background: '#FAF8F5',
    card: '#FFFFFF',
    text: '#232B27',
    border: '#E9E4DA',
  },
};

function RootLayoutNav() {
  return (
    <FeedMeProvider>
      <ThemeProvider value={FeedMeNavTheme}>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: '#FAF8F5' },
            statusBarStyle: 'dark',
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="meal/[id]"
            options={{
              title: 'Detalle de comida',
              headerBackTitle: 'Atrás',
              headerStyle: { backgroundColor: '#FFFFFF' },
              headerTintColor: '#232B27',
              headerShadowVisible: true,
            }}
          />
          <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
        </Stack>
      </ThemeProvider>
    </FeedMeProvider>
  );
}
