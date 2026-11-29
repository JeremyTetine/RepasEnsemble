import { Alert, Platform } from 'react-native';

export function showLogoutFeedback(title: string, message: string) {
  if (Platform.OS === 'web') {
    window.alert(message);
    return;
  }

  Alert.alert(title, message);
}
