import { describe, expect, it } from "vitest";
import {
  cleanDisplayName,
  formatFriendlyStatus,
  formatMoney,
  getFirstName,
  getInitials,
} from "../utils/formatters";
import {
  isForceUpdateRequired,
  isUpdateAvailable,
  MobileReleaseManifest,
} from "../updates/versionCheck";

const sampleManifest: MobileReleaseManifest = {
  variant: "parent",
  app_name: "Tri - Edu Parent",
  package_id: "com.triedu.parent",
  latest_version: "1.2.0",
  latest_version_code: 8,
  min_supported_version_code: 6,
  force_update: false,
  apk_url: "https://tri-edu.teachermitra.com/downloads/tri-edu-parent-v1.2.0.apk",
  sha256: "a".repeat(64),
  size_bytes: 48_000_000,
  release_notes: ["Faster loading"],
};

describe("Mobile In-App Update Version Evaluation", () => {
  it("detects newer builds and honors minimum supported version enforcement", () => {
    expect(isUpdateAvailable(7, sampleManifest)).toBe(true);
    expect(isUpdateAvailable(8, sampleManifest)).toBe(false);
    expect(isUpdateAvailable(9, sampleManifest)).toBe(false);
    expect(isUpdateAvailable(7, null)).toBe(false);

    expect(isForceUpdateRequired(7, sampleManifest)).toBe(false);
    expect(isForceUpdateRequired(5, sampleManifest)).toBe(true);
    expect(isForceUpdateRequired(7, { ...sampleManifest, force_update: true })).toBe(true);
    expect(isForceUpdateRequired(8, { ...sampleManifest, force_update: true })).toBe(false);
  });
});

describe("Human-Friendly Display Formatters", () => {
  it("cleans demo prefixes/role suffixes and turns technical enums into calm labels", () => {
    expect(cleanDisplayName("[DEMO] Aarav Das (Student A1)")).toBe("Aarav Das");
    expect(getFirstName("[DEMO] Rajesh Das (Guardian A1)")).toBe("Rajesh");
    expect(getInitials("[DEMO] Aarav Das (Student A1)")).toBe("AD");
    expect(formatFriendlyStatus("PENDING_MANUAL_GRADING")).toBe("Being graded");
    expect(formatFriendlyStatus("NOT_SUBMITTED")).toBe("Due soon");
    expect(formatFriendlyStatus("MANUAL_UPI_REF")).toBe("UPI");
    expect(formatMoney("40000.00", "INR")).toBe("₹40,000");
  });
});
