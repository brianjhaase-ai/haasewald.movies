/* Design preview: keys are "set" so no setup screens interrupt. */
export { SECRET_INFO, maskSecret, type SecretName } from '../lib/secrets';
export async function getSecret(name: string): Promise<string | null> {
  return name === 'anthropic' ? null : 'preview-key';
}
export async function setSecret() {}
