// The app on phones: the site (dist/site) in a native shell, for iOS and Android. `npm run wrap`
// builds it and copies it into ios/ and android/; `npm run ios` opens it on the simulators.
import type { CapacitorConfig } from '@capacitor/cli';
import { CLOUD } from './src/mark.ts';

const config: CapacitorConfig = {
  appId: 'io.github.shawnvincent.bellsilence',
  appName: 'Bell & Silence',
  webDir: 'dist/site',
  backgroundColor: CLOUD,
  ios: {
    // the page draws under the notch and home bar itself (viewport-fit=cover, safe-area insets)
    contentInset: 'never',
    // the page scrolls (Home's list, the editor); it is kept from bouncing past its ends by its own overscroll-behavior
    scrollEnabled: true,
  },
};

export default config;
