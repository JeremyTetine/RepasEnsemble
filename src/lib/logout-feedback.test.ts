import { afterEach, describe, expect, it, vi } from 'vitest';
import { showLogoutFeedback } from './logout-feedback';

const { nativeAlert, platform } = vi.hoisted(() => ({
  nativeAlert: vi.fn(),
  platform: { os: 'web' },
}));

vi.mock('react-native', () => ({
  Alert: { alert: nativeAlert },
  Platform: {
    get OS() {
      return platform.os;
    },
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  platform.os = 'web';
});

describe('showLogoutFeedback', () => {
  it('uses the browser alert on Web', () => {
    const browserAlert = vi.fn();
    vi.stubGlobal('window', { alert: browserAlert });

    showLogoutFeedback(
      'Déconnexion réussie',
      'Vous avez été déconnecté avec succès.'
    );

    expect(browserAlert).toHaveBeenCalledWith(
      'Vous avez été déconnecté avec succès.'
    );
    expect(nativeAlert).not.toHaveBeenCalled();
  });

  it('uses the native alert on iPhone', () => {
    platform.os = 'ios';

    showLogoutFeedback(
      'Déconnexion impossible',
      'Échec de déconnexion.'
    );

    expect(nativeAlert).toHaveBeenCalledWith(
      'Déconnexion impossible',
      'Échec de déconnexion.'
    );
  });
});
