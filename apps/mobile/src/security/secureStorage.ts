/**
 * OS-backed SecureStore credential storage for Mobile (iOS Keychain / Android Keystore).
 * Never stores access tokens or refresh tokens in AsyncStorage.
 */

export interface StoredCredentials {
  accessToken: string;
  refreshToken: string;
}

export interface KeyValueSecureStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

const ACCESS_KEY = "edtech_access_token_v1";
const REFRESH_KEY = "edtech_refresh_token_v1";

export class CredentialVault {
  constructor(private readonly store: KeyValueSecureStore) {}

  async save(creds: StoredCredentials): Promise<void> {
    await this.store.setItemAsync(ACCESS_KEY, creds.accessToken);
    await this.store.setItemAsync(REFRESH_KEY, creds.refreshToken);
  }

  async read(): Promise<StoredCredentials | null> {
    const [accessToken, refreshToken] = await Promise.all([
      this.store.getItemAsync(ACCESS_KEY),
      this.store.getItemAsync(REFRESH_KEY),
    ]);
    if (!accessToken || !refreshToken) return null;
    return { accessToken, refreshToken };
  }

  async clearAll(): Promise<void> {
    await Promise.all([
      this.store.deleteItemAsync(ACCESS_KEY),
      this.store.deleteItemAsync(REFRESH_KEY),
    ]);
  }
}

export async function createNativeVault(): Promise<CredentialVault> {
  const SecureStore = await import("expo-secure-store");
  return new CredentialVault({
    getItemAsync: (k) => SecureStore.getItemAsync(k),
    setItemAsync: (k, v) => SecureStore.setItemAsync(k, v),
    deleteItemAsync: (k) => SecureStore.deleteItemAsync(k),
  });
}
