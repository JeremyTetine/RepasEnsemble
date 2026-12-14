
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { authStorage } from '@/lib/auth-storage';
import { assertSupabaseEnvironment } from '@/lib/app-environment';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
const appUrl = process.env.EXPO_PUBLIC_APP_URL;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Configuration Supabase incomplète. Vérifiez les variables publiques Expo nécessaires.'
  );
}

assertSupabaseEnvironment({
  appEnvironment: process.env.EXPO_PUBLIC_APP_ENV,
  appUrl,
  supabaseUrl,
  runtimeOrigin:
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? window.location.origin
      : undefined,
});

export function getSupabaseEnvironmentStatus() {
  return {
    configured: Boolean(supabaseUrl && supabaseKey),
    missingUrl: !supabaseUrl,
    missingAnonKey: !supabaseKey,
  };
}

export const supabase = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      storage: authStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
