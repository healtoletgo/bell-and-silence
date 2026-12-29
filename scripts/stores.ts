// The stores' keys, kept outside the repo in one file shared by the organisation's apps:
// ~/.config/healtoletgo/stores.json, readable by its owner only. Each part is read when a platform
// needs it, and a missing field says what to make. Every path's name ends in File.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const STORES = join(homedir(), '.config/healtoletgo/stores.json');

export interface Apple {
  /** the developer team's ID (developer.apple.com, Membership) */
  team: string;
  /** an App Store Connect API key (Users and Access, Integrations, App Store Connect API), role Admin (Xcode makes the distribution certificate with it) */
  keyId: string;
  issuer: string;
  /** its AuthKey_<keyId>.p8 */
  keyFile: string;
}
/** What signs the Play build. */
export interface UploadKey {
  /** the upload keystore (keytool -genkeypair), and the key in it */
  keystoreFile: string;
  keystorePassword: string;
  keyAlias: string;
  keyPassword: string;
}
/** What sends it, too. */
export interface Google extends UploadKey {
  /** a Google Cloud service account's JSON key, invited in Play Console with release rights */
  serviceAccountFile: string;
}

const MAKE: Record<string, string> = {
  team: 'the team ID from developer.apple.com, Membership details',
  keyId: 'an App Store Connect API key: appstoreconnect.apple.com, Users and Access, Integrations',
  issuer: 'the Issuer ID shown above the API keys',
  keyFile: 'the path to the AuthKey_<keyId>.p8 downloaded with the key',
  serviceAccountFile: 'the path to a service account JSON key with release rights in Play Console',
  keystoreFile:
    'the path to the upload keystore (keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000)',
  keystorePassword: 'the keystore password',
  keyAlias: 'the key alias in the keystore (upload)',
  keyPassword: 'the key password',
};

function part<T>(name: 'apple' | 'google', fields: (keyof T & string)[]): T {
  if (!existsSync(STORES)) throw new Error(`stores: no ${STORES} (see DESIGN.md: Store releases)`);
  let all: Record<string, Record<string, unknown>>;
  try {
    all = JSON.parse(readFileSync(STORES, 'utf8'));
  } catch (e) {
    throw new Error(`stores: ${STORES} is not JSON: ${(e as Error).message}`);
  }
  if ((statSync(STORES).mode & 0o077) !== 0) throw new Error(`stores: ${STORES} is readable by others (chmod 600)`);
  const got = all[name] ?? {};
  const missing = fields.filter((f) => typeof got[f] !== 'string' || got[f] === '');
  if (missing.length)
    throw new Error(`stores: ${STORES} lacks ${missing.map((f) => `\n  ${name}.${f}: ${MAKE[f]}`).join('')}`);
  // a path may start at home (~/), as people write them
  const out: Record<string, unknown> = { ...got };
  for (const f of fields) if (f.endsWith('File')) out[f] = (got[f] as string).replace(/^~(?=\/)/, homedir());
  return out as T;
}

export const apple = (): Apple => part<Apple>('apple', ['team', 'keyId', 'issuer', 'keyFile']);
const UPLOAD_KEY: (keyof UploadKey)[] = ['keystoreFile', 'keystorePassword', 'keyAlias', 'keyPassword'];
/** The upload key alone: a build is signed before Play knows any service account. */
export const uploadKey = (): UploadKey => part<UploadKey>('google', UPLOAD_KEY);
export const google = (): Google => part<Google>('google', ['serviceAccountFile', ...UPLOAD_KEY]);
