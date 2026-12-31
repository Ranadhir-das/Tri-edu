export interface MobileReleaseManifest {
  variant: string;
  app_name: string;
  package_id: string;
  latest_version: string;
  latest_version_code: number;
  min_supported_version_code: number;
  force_update: boolean;
  apk_url: string;
  sha256: string;
  size_bytes: number;
  release_notes: string[];
}

export function isUpdateAvailable(
  installedVersionCode: number,
  manifest: MobileReleaseManifest | null,
): boolean {
  if (!manifest) return false;
  return Number(manifest.latest_version_code || 0) > Number(installedVersionCode || 0);
}

export function isForceUpdateRequired(
  installedVersionCode: number,
  manifest: MobileReleaseManifest | null,
): boolean {
  if (!manifest || !isUpdateAvailable(installedVersionCode, manifest)) return false;
  return (
    Boolean(manifest.force_update) ||
    installedVersionCode < Number(manifest.min_supported_version_code || 0)
  );
}
