import type { ExpoConfig } from 'expo/config';

// Version comes from the release tag in CI (APP_VERSION=1.2.3, VERSION_CODE=10203).
const version = process.env.APP_VERSION ?? require("./package.json").version;
const [maj, min, pat] = version.split('.').map((n: string) => parseInt(n, 10) || 0);
const versionCode = parseInt(process.env.VERSION_CODE ?? '', 10) || maj * 10000 + min * 100 + pat;

const config: ExpoConfig = {
  name: 'Family Feature',
  // Internal ids below stay the same so updates install over the existing app and keep your data.
  slug: 'haasewald-movies',
  version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'haasewald',
  userInterfaceStyle: 'dark',
  backgroundColor: '#020A26',
  android: {
    package: 'com.haasewald.movies',
    versionCode,
    adaptiveIcon: {
      backgroundColor: '#020A26',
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
  web: {
    bundler: 'metro',
    output: 'single',
    name: 'Family Feature',
    shortName: 'Family Feature',
    themeColor: '#020A26',
    backgroundColor: '#020A26',
    display: 'standalone',
    favicon: './assets/images/icon.png',
  },
  plugins: [
    // Android 8.0 or newer: needed by the phone's built-in AI (Google ML Kit).
    ['expo-build-properties', { android: { minSdkVersion: 26 } }],
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#020A26',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
      },
    ],
  ],
  experiments: {
    typedRoutes: false,
    // The web version is published under a sub-path (GitHub Pages); set by the web workflow.
    ...(process.env.WEB_BASE_URL ? { baseUrl: process.env.WEB_BASE_URL } : {}),
    // Screens redraw only the parts that changed (React Compiler, built into Expo).
    reactCompiler: true,
  },
  extra: {
    // Household sync across phones uses the same free Firebase project as the Haasewald GPS app.
    // The key comes from a GitHub secret at build time; without it the app works, minus sync.
    firebase: {
      apiKey: process.env.FIREBASE_API_KEY ?? '',
      databaseUrl: process.env.FIREBASE_DB_URL ?? 'https://haasewald-default-rtdb.firebaseio.com',
    },
  },
};

export default config;
