import { requireOptionalNativeModule } from 'expo';

export type PhoneAiStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

interface OnDeviceAiNative {
  status(): Promise<PhoneAiStatus>;
  /** Returns the status after downloading, or "failed: <reason>". */
  download(): Promise<string>;
  generate(prompt: string, temperature: number, maxTokens: number): Promise<string>;
}

/** The phone's built-in AI, or null where the native part isn't present (tests, older builds). */
export const OnDeviceAi = requireOptionalNativeModule<OnDeviceAiNative>('OnDeviceAi');
