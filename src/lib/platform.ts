import { Platform } from 'react-native';

/** The iPhone/browser version: no AI (Ask, taste review) and no key screens for Claude. */
export const IS_WEB = Platform.OS === 'web';
