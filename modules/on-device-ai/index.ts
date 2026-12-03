import { requireOptionalNativeModule } from 'expo';

export type PhoneAiStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export interface PhoneAiDetails {
  status: PhoneAiStatus;
  /** The phone's raw answer: 0 unavailable, 1 downloadable, 2 downloading, 3 available, -1 error. */
  code: number;
  error: string | null;
  aicore: string;
  device: string;
}

interface OnDeviceAiNative {
  details(): Promise<PhoneAiDetails>;
  status(): Promise<PhoneAiStatus>;
  /** Returns the status after downloading, or "failed: <reason>". */
  download(): Promise<string>;
  generate(prompt: string, temperature: number, maxTokens: number): Promise<string>;
}

/** The phone's built-in AI, or null where the native part isn't present (tests, older builds). */
export const OnDeviceAi = requireOptionalNativeModule<OnDeviceAiNative>('OnDeviceAi');
