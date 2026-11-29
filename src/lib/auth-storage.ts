import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { SupportedStorage } from '@supabase/supabase-js';

const memoryStorage = new Map<string, string>();

function isBrowser() {
  return (
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined'
  );
}

export const authStorage: SupportedStorage = {
  async getItem(key: string) {
    if (Platform.OS === 'web') {
      if (isBrowser()) return window.localStorage.getItem(key);
      return memoryStorage.get(key) ?? null;
    }
    return AsyncStorage.getItem(key);
  },
  async setItem(key: string, value: string) {
    if (Platform.OS === 'web') {
      if (isBrowser()) {
        window.localStorage.setItem(key, value);
      } else {
        memoryStorage.set(key, value);
      }
      return;
    }
    await AsyncStorage.setItem(key, value);
  },
  async removeItem(key: string) {
    if (Platform.OS === 'web') {
      if (isBrowser()) {
        window.localStorage.removeItem(key);
      } else {
        memoryStorage.delete(key);
      }
      return;
    }
    await AsyncStorage.removeItem(key);
  },
};
