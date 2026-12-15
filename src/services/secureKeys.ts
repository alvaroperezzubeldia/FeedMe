import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const GEMINI_KEY_NAME = 'feedme_gemini_api_key';
const OPENROUTER_KEY_NAME = 'feedme_openrouter_api_key';

async function getItem(key: string): Promise<string> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  }
  const value = await SecureStore.getItemAsync(key);
  return value ?? '';
}

async function setItem(key: string, value: string): Promise<void> {
  const trimmed = value.trim();
  if (Platform.OS === 'web') {
    try {
      if (trimmed) {
        window.localStorage.setItem(key, trimmed);
      } else {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore web storage errors
    }
    return;
  }
  if (trimmed) {
    await SecureStore.setItemAsync(key, trimmed);
  } else {
    await SecureStore.deleteItemAsync(key);
  }
}

export async function getGeminiApiKey(): Promise<string> {
  return getItem(GEMINI_KEY_NAME);
}

export async function setGeminiApiKey(key: string): Promise<void> {
  return setItem(GEMINI_KEY_NAME, key);
}

export async function getOpenRouterApiKey(): Promise<string> {
  return getItem(OPENROUTER_KEY_NAME);
}

export async function setOpenRouterApiKey(key: string): Promise<void> {
  return setItem(OPENROUTER_KEY_NAME, key);
}

export async function clearAllApiKeys(): Promise<void> {
  await Promise.all([setGeminiApiKey(''), setOpenRouterApiKey('')]);
}
