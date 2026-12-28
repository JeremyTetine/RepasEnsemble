import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Détecte la connectivité sur le web (navigator.onLine + événements
// online/offline). Sur natif, retourne null : la bannière hors
// connexion n'est pas affichée faute de détection fiable.
export function useOnlineStatus(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(() =>
    Platform.OS === 'web' && typeof navigator !== 'undefined'
      ? navigator.onLine
      : null
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') {
      return;
    }
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return online;
}
