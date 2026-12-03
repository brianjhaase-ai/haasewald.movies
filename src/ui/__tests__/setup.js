jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

// In-app trailer player: a plain view stands in for the native web view.
jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { WebView: (props) => require('react').createElement(View, { testID: 'webview', ...props }) };
});
