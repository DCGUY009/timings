import { registerSW } from 'virtual:pwa-register';
import { listenForInstall, usePwaStore } from './store';

const UPDATE_CHECK_MS = 60 * 60 * 1000;

export function setupPwa() {
  listenForInstall();
  const update = registerSW({
    onNeedRefresh() {
      usePwaStore.setState({ applyUpdate: () => void update(true) });
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Installed apps can stay open for days, so look for new versions on return.
      let checkedAt = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - checkedAt < UPDATE_CHECK_MS) return;
        checkedAt = Date.now();
        registration.update().catch(() => undefined);
      });
    },
  });
}
