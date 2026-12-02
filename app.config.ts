import type { ExpoConfig } from 'expo/config';

// Version comes from the release tag in CI (APP_VERSION=1.2.3, VERSION_CODE=10203).
const version = process.env.APP_VERSION ?? require("./package.json").version;
const [maj, min, pat] = version.split('.').map((n: string) => parseInt(n, 10) || 0);
const versionCode = parseInt(process.env.VERSION_CODE ?? '', 10) || maj * 10000 + min * 100 + pat;

const config: ExpoConfig = {
  name: 'Double Feature',
  // Internal ids below stay the same so updates install over the existing app and keep your data.
  slug: 'haasewald-movies',
  version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'haasewald',
  userInterfaceStyle: 'dark',
  backgroundColor: '#09090D',
  android: {
    package: 'com.haasewald.movies',
    versionCode,
    adaptiveIcon: {
      backgroundColor: '#09090D',
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Lets the app hand a downloaded update to Android's installer (you still confirm it).
    permissions: ['android.permission.REQUEST_INSTALL_PACKAGES'],
    // Only network access is needed otherwise. No location, contacts, storage permissions.
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#09090D',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
  },
};

export default config;
