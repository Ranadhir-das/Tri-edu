"use client";

import React, { useEffect, useState } from "react";
import { LiveKitVideoStage } from "@/components/live/LiveKitVideoStage";

interface LiveEmbedPayload {
  wsUrl: string;
  token: string;
  livekitMode: string;
  isHost: boolean;
  roomTitle: string;
  canPublishAudio: boolean;
  canPublishVideo: boolean;
  protectContent?: boolean;
  watermarkLabel?: string;
}

declare global {
  interface Window {
    __TRIEDU_LIVE_JOIN__?: LiveEmbedPayload;
    ReactNativeWebView?: {
      postMessage: (data: string) => void;
    };
  }
}

/**
 * Zero-chrome embedded LiveKit WebRTC stage for the Tri - Edu Android/iOS mobile app.
 * Credentials arrive strictly via in-memory postMessage / injected JS global — never in URL query strings.
 */
export default function LiveClassroomEmbedPage() {
  const [payload, setPayload] = useState<LiveEmbedPayload | null>(null);

  useEffect(() => {
    const apply = (raw: unknown) => {
      try {
        const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as Partial<LiveEmbedPayload>;
        if (parsed && typeof parsed.token === "string" && typeof parsed.wsUrl === "string") {
          setPayload({
            wsUrl: parsed.wsUrl,
            token: parsed.token,
            livekitMode: parsed.livekitMode || "LIVEKIT_SERVER",
            isHost: Boolean(parsed.isHost),
            roomTitle: parsed.roomTitle || "Live Classroom",
            canPublishAudio: Boolean(parsed.canPublishAudio),
            canPublishVideo: Boolean(parsed.canPublishVideo),
            protectContent: parsed.protectContent !== undefined ? Boolean(parsed.protectContent) : !parsed.isHost,
            watermarkLabel: typeof parsed.watermarkLabel === "string" ? parsed.watermarkLabel : "",
          });
        }
      } catch {
        // Ignore malformed non-classroom messages
      }
    };

    if (window.__TRIEDU_LIVE_JOIN__) {
      apply(window.__TRIEDU_LIVE_JOIN__);
    }

    const onWindowMsg = (ev: MessageEvent) => apply(ev.data);
    const onDocMsg = (ev: Event) => apply((ev as MessageEvent).data);
    window.addEventListener("message", onWindowMsg);
    document.addEventListener("message", onDocMsg);
    window.ReactNativeWebView?.postMessage(JSON.stringify({ type: "EMBED_READY" }));

    return () => {
      window.removeEventListener("message", onWindowMsg);
      document.removeEventListener("message", onDocMsg);
    };
  }, []);

  return (
    <div className="flex min-h-dvh w-full flex-col justify-center bg-[#0F1115] p-3 text-white">
      {payload ? (
        <LiveKitVideoStage
          wsUrl={payload.wsUrl}
          token={payload.token}
          livekitMode={payload.livekitMode}
          isHost={payload.isHost}
          roomTitle={payload.roomTitle}
          canPublishAudio={payload.canPublishAudio}
          canPublishVideo={payload.canPublishVideo}
          protectContent={payload.protectContent}
          watermarkLabel={payload.watermarkLabel}
          onDisconnected={() => {
            window.ReactNativeWebView?.postMessage(JSON.stringify({ type: "DISCONNECTED" }));
          }}
        />
      ) : (
        <div className="mx-auto flex max-w-sm flex-col items-center gap-2 rounded-xl border border-white/10 bg-[#171A21] p-6 text-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#1D4ED8] border-t-transparent" />
          <p className="text-xs font-medium text-white">Connecting to Live Classroom...</p>
          <p className="text-[11px] text-slate-400">Waiting for authenticated LiveKit session token.</p>
        </div>
      )}
    </div>
  );
}
