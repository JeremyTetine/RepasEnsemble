import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

// Alert.alert est silencieux sur le web : showAppAlert garde
// l'API Alert.alert (titre, message, boutons) mais affiche une
// vraie boîte de dialogue via AppAlertHost sur le web.

type AlertButton = {
  text?: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
};

type AlertRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: (AlertButton & { text: string })[];
};

const pending: AlertRequest[] = [];
const listeners = new Set<() => void>();
let seq = 0;

export function showAppAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[]
) {
  const normalized =
    buttons && buttons.length > 0
      ? buttons.map(b => ({ ...b, text: b.text || 'OK' }))
      : [{ text: 'OK' }];

  if (Platform.OS !== 'web') {
    Alert.alert(title, message, normalized);
    return;
  }

  pending.push({ id: ++seq, title, message, buttons: normalized });
  listeners.forEach(listener => listener());
}

export function AppAlertHost() {
  const [queue, setQueue] = useState<AlertRequest[]>([]);

  useEffect(() => {
    const sync = () => {
      const fresh = pending.splice(0);
      if (fresh.length > 0) {
        setQueue(current => [...current, ...fresh]);
      }
    };
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const current = queue[0];
  if (!current) return null;

  function dismiss() {
    setQueue(items => items.slice(1));
  }

  function press(button: AlertButton) {
    dismiss();
    button.onPress?.();
  }

  const isDestructive = (button: AlertButton) =>
    button.style === 'destructive';
  const isCancel = (button: AlertButton) => button.style === 'cancel';

  return (
    <Modal transparent visible animationType="fade">
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? (
            <Text style={styles.message}>{current.message}</Text>
          ) : null}
          <View style={styles.buttons}>
            {current.buttons.map((button, index) => (
              <Pressable
                key={index}
                style={[
                  styles.button,
                  isDestructive(button) && styles.buttonDestructive,
                  isCancel(button) && styles.buttonCancel,
                  current.buttons.length > 2 && styles.buttonWrap,
                ]}
                onPress={() => press(button)}
              >
                <Text
                  style={[
                    styles.buttonText,
                    isDestructive(button) && styles.buttonTextDestructive,
                    isCancel(button) && styles.buttonTextCancel,
                  ]}
                >
                  {button.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 25, 15, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  title: {
    color: '#24352B',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
  },
  message: {
    color: '#6B5B45',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    flexWrap: 'wrap',
  },
  button: {
    backgroundColor: '#1E5B3F',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  buttonCancel: {
    backgroundColor: '#F0EDE6',
  },
  buttonDestructive: {
    backgroundColor: '#D64541',
  },
  buttonWrap: {
    flexGrow: 1,
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  buttonTextCancel: {
    color: '#6B5B45',
  },
  buttonTextDestructive: {
    color: '#FFFFFF',
  },
});
