// The app on phones: the site (dist/site) in a native shell, for iOS and Android. `npm run native`
// builds it and copies it into ios/ and android/; then open either in Xcode or Android Studio.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.shawnvincent.bellsilence',
  appName: 'Bell & Silence',
  webDir: 'dist/site',
  backgroundColor: '#fbf9f4',
  ios: {
    // the page draws under the notch and home bar itself (viewport-fit=cover, safe-area insets)
    contentInset: 'never',
    // a meditation app is not scrolled past its ends
    scrollEnabled: true,
  },
  android: {
    backgroundColor: '#fbf9f4',
  },
};

export default config;
