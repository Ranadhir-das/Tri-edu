"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  MonitorUp,
  Radio,
  RefreshCw,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  ConnectionState,
  LocalParticipant,
  Participant,
  RemoteParticipant,
  Room,
  RoomEvent,
  Track,
  TrackPublication,
} from "livekit-client";

interface ParticipantTileData {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
  cameraTrack: Track | null;
  screenTrack: Track | null;
  audioTrack: Track | null;
  micMuted: boolean;
}

function VideoTrackView({
  track,
  muted = false,
  mirror = false,
  protectContent = false,
  className = "",
}: {
  track: Track;
  muted?: boolean;
  mirror?: boolean;
  protectContent?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      disablePictureInPicture={protectContent}
      controlsList={protectContent ? "nodownload noremoteplayback noplaybackrate" : undefined}
      onContextMenu={protectContent ? (e) => e.preventDefault() : undefined}
      draggable={protectContent ? false : undefined}
      className={`h-full w-full object-cover ${mirror ? "-scale-x-100" : ""} ${protectContent ? "select-none" : ""} ${className}`}
    />
  );
}

function AudioTrackPlayer({ track }: { track: Track }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <audio ref={ref} autoPlay playsInline />;
}

function collectTiles(room: Room): ParticipantTileData[] {
  const list: ParticipantTileData[] = [];
  const extract = (p: Participant, isLocal: boolean): ParticipantTileData => {
    let cameraTrack: Track | null = null;
    let screenTrack: Track | null = null;
    let audioTrack: Track | null = null;
    let micMuted = true;

    p.trackPublications.forEach((pub: TrackPublication) => {
      if (pub.source === Track.Source.Camera && pub.track && !pub.isMuted) {
        cameraTrack = pub.track;
      } else if (pub.source === Track.Source.ScreenShare && pub.track && !pub.isMuted) {
        screenTrack = pub.track;
      } else if (pub.source === Track.Source.Microphone) {
        micMuted = pub.isMuted;
        if (pub.track && !isLocal) audioTrack = pub.track;
      }
    });

    return {
      identity: p.identity,
      name: p.name || p.identity,
      isLocal,
      isSpeaking: p.isSpeaking,
      cameraTrack,
      screenTrack,
      audioTrack,
      micMuted,
    };
  };

  list.push(extract(room.localParticipant as LocalParticipant, true));
  room.remoteParticipants.forEach((rp: RemoteParticipant) => {
    list.push(extract(rp, false));
  });
  return list;
}

export function LiveKitVideoStage({
  wsUrl,
  token,
  livekitMode,
  isHost,
  roomTitle,
  canPublishAudio,
  canPublishVideo,
  protectContent = false,
  watermarkLabel = "",
  onDisconnected,
}: {
  wsUrl: string;
  token: string | null;
  livekitMode: string;
  isHost: boolean;
  roomTitle: string;
  canPublishAudio: boolean;
  canPublishVideo: boolean;
  protectContent?: boolean;
  watermarkLabel?: string;
  onDisconnected?: () => void;
}) {
  const roomRef = useRef<Room | null>(null);
  const [connState, setConnState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [tiles, setTiles] = useState<ParticipantTileData[]>([]);
  const [micEnabled, setMicEnabled] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [mediaError, setMediaError] = useState("");

  const syncTiles = useCallback(() => {
    const r = roomRef.current;
    if (!r) {
      setTiles([]);
      return;
    }
    setTiles(collectTiles(r));
    setMicEnabled(r.localParticipant.isMicrophoneEnabled);
    setCamEnabled(r.localParticipant.isCameraEnabled);
    setScreenEnabled(r.localParticipant.isScreenShareEnabled);
  }, []);

  useEffect(() => {
    if (!token || livekitMode !== "LIVEKIT_SERVER") {
      return;
    }

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    roomRef.current = room;

    const handleChange = () => syncTiles();
    room.on(RoomEvent.ConnectionStateChanged, (state) => {
      setConnState(state);
      syncTiles();
    });
    room.on(RoomEvent.ParticipantConnected, handleChange);
    room.on(RoomEvent.ParticipantDisconnected, handleChange);
    room.on(RoomEvent.TrackSubscribed, handleChange);
    room.on(RoomEvent.TrackUnsubscribed, handleChange);
    room.on(RoomEvent.TrackMuted, handleChange);
    room.on(RoomEvent.TrackUnmuted, handleChange);
    room.on(RoomEvent.LocalTrackPublished, handleChange);
    room.on(RoomEvent.LocalTrackUnpublished, handleChange);
    room.on(RoomEvent.ActiveSpeakersChanged, handleChange);
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      setAudioBlocked(!room.canPlaybackAudio);
    });
    room.on(RoomEvent.Disconnected, () => {
      setConnState(ConnectionState.Disconnected);
      setTiles([]);
      onDisconnected?.();
    });

    let cancelled = false;
    void (async () => {
      try {
        setMediaError("");
        setConnState(ConnectionState.Connecting);
        await room.connect(wsUrl, token);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        setAudioBlocked(!room.canPlaybackAudio);
        syncTiles();
      } catch (err) {
        if (!cancelled) {
          setMediaError(
            err instanceof Error
              ? `LiveKit media connection failed: ${err.message}`
              : "Could not connect to LiveKit WebRTC server.",
          );
          setConnState(ConnectionState.Disconnected);
        }
      }
    })();

    return () => {
      cancelled = true;
      void room.disconnect();
      roomRef.current = null;
    };
  }, [token, wsUrl, livekitMode, syncTiles, onDisconnected]);

  const toggleMic = async () => {
    const r = roomRef.current;
    if (!r) return;
    setMediaError("");
    try {
      await r.localParticipant.setMicrophoneEnabled(!micEnabled);
      syncTiles();
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Microphone access denied by browser.");
    }
  };

  const toggleCam = async () => {
    const r = roomRef.current;
    if (!r) return;
    setMediaError("");
    try {
      await r.localParticipant.setCameraEnabled(!camEnabled);
      syncTiles();
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Camera access denied by browser.");
    }
  };

  const toggleScreen = async () => {
    const r = roomRef.current;
    if (!r || !isHost) return;
    setMediaError("");
    try {
      await r.localParticipant.setScreenShareEnabled(!screenEnabled);
      syncTiles();
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "Screen share cancelled or blocked.");
    }
  };

  const handleEnableAudio = async () => {
    const r = roomRef.current;
    if (!r) return;
    try {
      await r.startAudio();
      setAudioBlocked(!r.canPlaybackAudio);
    } catch {
      // browser requires direct user gesture
    }
  };

  const screenTile = tiles.find((t) => t.screenTrack !== null);

  // Suppress print/save/screenshot shortcuts when student content protection is active
  useEffect(() => {
    if (!protectContent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (e.key === "PrintScreen" || ((e.ctrlKey || e.metaKey) && (key === "p" || key === "s"))) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [protectContent]);

  if (livekitMode !== "LIVEKIT_SERVER") {
    return (
      <div className="rounded-xl border border-[#2C332F] bg-[#161917] p-4 text-xs text-[#D6D3C9]">
        <div className="flex items-center gap-2 font-medium text-white">
          <Radio className="h-4 w-4 text-[#D97706]" />
          Local Contract Simulation Mode (Development Only)
        </div>
        <p className="mt-1.5 leading-relaxed text-[#A8A49B]">
          Short-lived HS256 JWT credentials, moderation policies, chat, and attendance reconciliation are active. Live
          WebRTC audio/video activates automatically on production servers with LiveKit SFU enabled.
        </p>
      </div>
    );
  }

  return (
    <div
      onContextMenu={protectContent ? (e) => e.preventDefault() : undefined}
      className={`space-y-3 rounded-xl border border-[#262B28] bg-[#141715] p-4 text-[#EFECE4] ${
        protectContent ? "select-none print:hidden" : ""
      }`}
    >
      {/* Live WebRTC Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          {connState === ConnectionState.Connected ? (
            <Wifi className="h-4 w-4 text-emerald-400" />
          ) : (
            <WifiOff className="h-4 w-4 text-amber-400" />
          )}
          <span className="text-xs font-semibold tracking-wide text-white">
            {connState === ConnectionState.Connected
              ? `LiveKit WebRTC Connected · ${tiles.length} participant(s)`
              : connState === ConnectionState.Connecting
                ? "Connecting to LiveKit SFU..."
                : token
                  ? "WebRTC Disconnected"
                  : `Ready to join ${roomTitle}`}
          </span>
        </div>

        {audioBlocked ? (
          <button
            type="button"
            onClick={handleEnableAudio}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Click to Enable Classroom Audio
          </button>
        ) : null}
      </div>

      {mediaError ? (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
          {mediaError}
        </div>
      ) : null}

      {/* Hidden Audio Renderers for Remote Participants */}
      {tiles.map((t) =>
        !t.isLocal && t.audioTrack ? <AudioTrackPlayer key={`aud-${t.identity}`} track={t.audioTrack} /> : null,
      )}

      {/* Active Screen Share Spotlight */}
      {screenTile && screenTile.screenTrack ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-white/15 bg-black">
          <VideoTrackView
            track={screenTile.screenTrack}
            muted={screenTile.isLocal}
            protectContent={protectContent}
            className="object-contain"
          />
          {protectContent && watermarkLabel ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              <span className="-rotate-12 font-mono text-xs font-semibold tracking-wider text-white/20">
                {watermarkLabel}
              </span>
            </div>
          ) : null}
          <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white">
            {screenTile.name} — Screen Share
          </span>
        </div>
      ) : null}

      {/* Participant Camera Video Grid */}
      {connState === ConnectionState.Connected ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tiles.map((t) => (
            <div
              key={t.identity}
              className={`relative aspect-video overflow-hidden rounded-lg border bg-[#1D221F] ${
                t.isSpeaking ? "border-emerald-400 ring-1 ring-emerald-400/50" : "border-white/10"
              }`}
            >
              {t.cameraTrack ? (
                <VideoTrackView
                  track={t.cameraTrack}
                  muted={t.isLocal}
                  mirror={t.isLocal}
                  protectContent={protectContent}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#A8A49B]">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1D4ED8] text-sm font-semibold text-white">
                    {t.name.slice(0, 2).toUpperCase()}
                  </div>
                  <span className="text-xs font-medium text-[#E5E2DA]">{t.name}</span>
                  <span className="text-xs text-[#8E8B82]">Camera off</span>
                </div>
              )}
              {protectContent && watermarkLabel ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
                >
                  <span className="-rotate-12 font-mono text-xs font-semibold tracking-wider text-white/18">
                    {watermarkLabel}
                  </span>
                </div>
              ) : null}
              <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
                <span className="truncate rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
                  {t.name} {t.isLocal ? "(You)" : ""}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                    t.micMuted ? "bg-rose-950/85 text-rose-200" : "bg-emerald-950/85 text-emerald-200"
                  }`}
                >
                  {t.micMuted ? "Muted" : "Live Mic"}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex min-h-[160px] flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/25 p-6 text-center">
          <Radio className="mb-2 h-6 w-6 text-[#A8A49B]" />
          <p className="text-xs font-medium text-white">
            {token
              ? "Establishing encrypted WebRTC media stream..."
              : isHost
                ? "Click 'Mint Host Token & Connect' to publish live audio, camera, and screen share."
                : "Click 'Join Live Class' to connect to your teacher's live video & audio stream."}
          </p>
        </div>
      )}

      {/* Live WebRTC Hardware Controls */}
      {connState === ConnectionState.Connected ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            disabled={!isHost && !canPublishAudio}
            onClick={toggleMic}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-45 ${
              micEnabled ? "bg-[#1D4ED8] text-white" : "bg-white/10 text-white hover:bg-white/15"
            }`}
          >
            {micEnabled ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            {!isHost && !canPublishAudio ? "Mic Locked by Host" : micEnabled ? "Mute Mic" : "Enable Mic"}
          </button>

          <button
            type="button"
            disabled={!isHost && !canPublishVideo}
            onClick={toggleCam}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-45 ${
              camEnabled ? "bg-[#1D4ED8] text-white" : "bg-white/10 text-white hover:bg-white/15"
            }`}
          >
            {camEnabled ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
            {!isHost && !canPublishVideo ? "Cam Locked by Host" : camEnabled ? "Stop Camera" : "Start Camera"}
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={toggleScreen}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                screenEnabled ? "bg-[#DC2626] text-white" : "bg-white/10 text-white hover:bg-white/15"
              }`}
            >
              <MonitorUp className="h-3.5 w-3.5" />
              {screenEnabled ? "Stop Screen Share" : "Share Screen"}
            </button>
          ) : null}

          <button
            type="button"
            onClick={syncTiles}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-[#D6D3C9] hover:bg-white/10"
          >
            <RefreshCw className="h-3 w-3" />
            Sync Tracks
          </button>
        </div>
      ) : null}
    </div>
  );
}
