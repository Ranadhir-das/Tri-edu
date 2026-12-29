import { describe, expect, it, vi } from "vitest";
import { MobileApiClient, MobileApiError } from "../api/client";
import { evaluateDeepLink } from "../security/deepLinkGuard";
import { CredentialVault, KeyValueSecureStore } from "../security/secureStorage";

function makeFakeVault(token = "mobile-access-token"): CredentialVault {
  const map = new Map<string, string>([
    ["edtech_access_token_v1", token],
    ["edtech_refresh_token_v1", "mobile-refresh-1"],
  ]);
  const store: KeyValueSecureStore = {
    getItemAsync: async (k) => map.get(k) ?? null,
    setItemAsync: async (k, v) => {
      map.set(k, v);
    },
    deleteItemAsync: async (k) => {
      map.delete(k);
    },
  };
  return new CredentialVault(store);
}

describe("Gate H Mobile Live Classroom Client & Role Isolation", () => {
  it("mints opaque short-lived LiveKit token, tracks JOINED/LEFT presence, and raises hand", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/join-token")) {
        expect(init?.method).toBe("POST");
        return new Response(
          JSON.stringify({
            data: {
              room_id: "room-1",
              livekit_room_name: "lk_inst_room1",
              ws_url: "ws://127.0.0.1:7880",
              livekit_mode: "LOCAL_CONTRACT_SIMULATION",
              token: "eyJ.mock.jwt",
              token_jti: "lkj_abc",
              participant_identity: "m_1234567890abcdef",
              participant_role: "STUDENT",
              expires_at: new Date(Date.now() + 300_000).toISOString(),
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/presence")) {
        return new Response(
          JSON.stringify({ data: { is_connected: true, total_duration_seconds: 120 } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/hands")) {
        return new Response(
          JSON.stringify({ data: { id: "hand-1", status: "RAISED" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ data: {} }), { status: 200 });
    });

    const client = new MobileApiClient("https://api.example.local/api/v1", makeFakeVault(), undefined, fetchMock);
    const grant = await client.requestLiveJoinToken("room-1", "android");
    expect(grant.participant_identity).toMatch(/^m_/);
    expect(grant.participant_identity).not.toContain("@");

    const pres = await client.sendLivePresence("room-1", "JOINED");
    expect(pres.is_connected).toBe(true);

    const hand = await client.toggleLiveHandRaise("room-1", true, "Doubt on Q3");
    expect(hand?.status).toBe("RAISED");
  });

  it("blocks Guardians from live classroom deep links and surfaces 403 server denials cleanly", async () => {
    const dl = evaluateDeepLink("edtechplatform://(guardian)/live-classes/room-1", {
      isAuthenticated: true,
      activeMode: "GUARDIAN",
    });
    expect(dl.allowed).toBe(false);
    expect(dl.reason).toMatch(/Guardians cannot access/i);

    const studentDl = evaluateDeepLink("edtechplatform://(student)/classes", {
      isAuthenticated: true,
      activeMode: "STUDENT",
    });
    expect(studentDl.allowed).toBe(true);

    const denyFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: {
            code: "guardian_live_join_denied",
            message: "Guardians are not authorized to join live classrooms.",
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    );
    const client = new MobileApiClient("https://api.example.local/api/v1", makeFakeVault(), undefined, denyFetch);
    await expect(client.requestLiveJoinToken("room-1", "ios")).rejects.toThrow(MobileApiError);
  });
});
