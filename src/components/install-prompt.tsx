import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint] = useState(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    return isIos && !standalone;
  });
  const [isAndroid] = useState(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    return /android/i.test(window.navigator.userAgent);
  });
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);

    return () =>
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
  }, []);

  if (dismissed || (!deferredPrompt && !showIosHint && !isAndroid)) return null;

  async function install() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') setDeferredPrompt(null);
  }

  return (
    <View style={styles.card}>
      <View style={styles.textBlock}>
        <Text style={styles.title}>Installer Repas Ensemble</Text>
        <Text style={styles.body}>
          {showIosHint && !deferredPrompt
            ? 'Sur iPhone : touche le bouton Partager dans Safari, puis « Sur l’écran d’accueil ».'
            : isAndroid && !deferredPrompt
              ? 'Sur Android : ouvre le menu ⋮ du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».'
              : 'Ajoute l’app à ton écran d’accueil pour l’ouvrir en un geste, comme une vraie appli.'}
        </Text>
      </View>
      {deferredPrompt ? (
        <Pressable style={styles.button} onPress={() => void install()}>
          <Text style={styles.buttonText}>Installer</Text>
        </Pressable>
      ) : null}
      <Pressable
        style={styles.closeButton}
        onPress={() => setDismissed(true)}
        accessibilityLabel="Fermer"
        hitSlop={8}
      >
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#EFE0C8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  textBlock: { flex: 1 },
  title: { color: '#B45309', fontSize: 15, fontWeight: '800' },
  body: { color: '#6B5B45', fontSize: 13, lineHeight: 18, marginTop: 4 },
  button: {
    backgroundColor: '#B45309',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  closeButton: { padding: 4 },
  closeText: { color: '#9AA79D', fontWeight: '800', fontSize: 14 },
});
