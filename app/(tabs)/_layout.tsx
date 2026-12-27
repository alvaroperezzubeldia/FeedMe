import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';

import { useAppTheme } from '@/src/theme/colors';

export default function TabLayout() {
  const { palette } = useAppTheme();

  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{
        lazy: false,
        sceneStyle: {
          backgroundColor: palette.background,
        },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
        headerStyle: {
          backgroundColor: palette.background,
        },
        headerTitleStyle: {
          fontWeight: '700',
          fontSize: 18,
          color: palette.text,
        },
        headerTintColor: palette.text,
        headerShadowVisible: false,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Hoy',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="heart-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="weekly"
        options={{
          title: 'Resumen',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="bar-chart-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Escanear',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="camera-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="advisor"
        options={{
          title: 'Asesor',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="sparkles-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="labs"
        options={{
          title: 'Analítica',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="water-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name="settings-outline"
              size={size}
              color={typeof color === 'string' ? color : palette.textMuted}
            />
          ),
        }}
      />
    </Tabs>
  );
}
