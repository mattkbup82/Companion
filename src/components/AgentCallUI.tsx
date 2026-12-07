"use client";

/**
 * LiveKit voice-agent UI.
 *
 * 1. **Pre-join** — No token yet; “Start call” posts the password + model to `/api/token`.
 * 2. **Calling** — In room, waiting for avatar readiness via `@lemonsliceai/avatar` `LiveKitAvatarReadyWatcher`.
 * 3. **Active** — Bot pipeline ready; full controls. If the avatar leaves (`ParticipantDisconnected`),
 *    we disconnect and return to pre-join.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useTrackToggle,
  useRoomContext,
  useRemoteParticipants,
  useTracks,
} from "@livekit/components-react";
import { LiveKitAvatarReadyWatcher } from "@lemonsliceai/avatar/livekit-react";
import { Track, RoomEvent, isVideoTrack, type Participant } from "livekit-client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AgentVideoView } from "@/components/agent-call/AgentVideoView";
import { CallControlsBar } from "@/components/agent-call/CallControlsBar";
import { PreJoinPreview } from "@/components/agent-call/PreJoinPreview";
import { SettingsPanel } from "@/components/SettingsPanel";

const WIDGET_ASPECT_RATIO = 2 / 3;

/** Text stream topic for agent chat */
const TOPIC_CHAT = "lk.chat";

const DEFAULT_PLACEHOLDER_VIDEO = "/welcome.mp4";

const NO_ANSWER_TIMEOUT_MS = 45_000;
const BACKGROUND_HANGUP_MS = 10_000;

function useRemoteAgentVideo() {
  const room = useRoomContext();
  const tracks = useTracks([Track.Source.Camera]);
  const remoteVideo = tracks.find(
    (t) =>
      t.publication.source === Track.Source.Camera &&
      t.participant?.identity !== room?.localParticipant?.identity,
  );
  const raw = remoteVideo?.publication?.track;
  const videoTrack = raw && isVideoTrack(raw) ? raw : null;
  const hasRemoteVideo = videoTrack != null;
  return { videoTrack, hasRemoteVideo };
}

/**
 * In-room UI: calling (compact) until `LiveKitAvatarReadyWatcher` reports the avatar is ready.
 */
function ActiveCallPanel({
  activeWidth,
  activeHeight,
  placeholderVideoUrl,
  onAvatarDisconnected,
  onHangUp,
  onNoAnswer,
}: {
  activeWidth: number;
  activeHeight: number;
  placeholderVideoUrl?: string | null;
  onAvatarDisconnected: () => void;
  onHangUp: () => void;
  onNoAnswer: () => void;
}) {
  const room = useRoomContext();
  const remoteParticipants = useRemoteParticipants();
  const { videoTrack } = useRemoteAgentVideo();

  const [avatarJoined, setAvatarJoined] = useState(false);
  const compactLayout = !avatarJoined;

  // Turn the mic on while it's still ringing. On Android, starting the mic switches the
  // phone into call-audio mode, which can mute playback for a few seconds; doing it early
  // keeps that from swallowing her first words.
  useEffect(() => {
    void room.localParticipant.setMicrophoneEnabled(true);
  }, [room]);

  // Hang up if the app goes to the background or the screen turns off, so a forgotten
  // call doesn't keep billing video minutes. A short grace period allows quick app switches.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        timer = setTimeout(() => {
          room.disconnect().catch(() => {});
          onHangUp();
        }, BACKGROUND_HANGUP_MS);
      } else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (timer) clearTimeout(timer);
    };
  }, [room, onHangUp]);

  // Give up if she hasn't appeared in time, instead of ringing forever.
  useEffect(() => {
    if (avatarJoined) return;
    const id = setTimeout(() => {
      room.disconnect().catch(() => {});
      onNoAnswer();
    }, NO_ANSWER_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [room, avatarJoined, onNoAnswer]);

  useEffect(() => {
    if (!compactLayout) return;
    const audio = new Audio("/sounds/ring.m4a");
    audio.volume = 0.5;
    const play = () => {
      audio.currentTime = 0;
      void audio.play().catch(() => {});
    };
    play();
    const id = setInterval(play, 2000);
    return () => {
      clearInterval(id);
      audio.pause();
    };
  }, [compactLayout]);

  const [message, setMessage] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const agentIdentity = remoteParticipants[0]?.identity ?? null;

  const showToast = useCallback((text: string, duration = 3000) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(text);
    setToastVisible(true);
    toastTimeoutRef.current = setTimeout(() => {
      setToastVisible(false);
      setToastMessage("");
      toastTimeoutRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    const handler = (
      segments: { text: string; final?: boolean }[],
      participant: { identity: string } | undefined,
    ) => {
      if (!participant || participant.identity !== room.localParticipant.identity) return;
      const text = segments.map((s) => s.text).join(" ").trim();
      if (text) showToast(text);
    };
    room.on(RoomEvent.TranscriptionReceived, handler);
    return () => {
      room.off(RoomEvent.TranscriptionReceived, handler);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, [room, showToast]);

  useEffect(() => {
    const onParticipantDisconnected = (_p: Participant) => {
      if (room.remoteParticipants.size > 0) return;
      setAvatarJoined(false);
      room.disconnect().catch(() => {});
      onAvatarDisconnected();
    };

    room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
    return () => {
      room.off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
    };
  }, [room, onAvatarDisconnected]);

  const { toggle: toggleMic, enabled: micEnabled, pending: micPending } = useTrackToggle({
    source: Track.Source.Microphone,
  });

  const handleSendMessage = useCallback(() => {
    const text = message.trim();
    if (!text) return;
    if (!agentIdentity) {
      console.warn("No agent in room, cannot send message");
      return;
    }
    setMessage("");
    showToast(text);
    room.localParticipant
      .sendText(text, {
        topic: TOPIC_CHAT,
        destinationIdentities: [agentIdentity],
      })
      .catch((e) => console.error("Send message failed:", e));
  }, [message, room, agentIdentity, showToast]);

  return (
    <div className="w-full flex flex-col items-center gap-4">
      <div className="relative flex flex-col items-center">
        <AgentVideoView
          compact={compactLayout}
          width={activeWidth}
          height={activeHeight}
          placeholderVideoUrl={placeholderVideoUrl}
          agentVideoTrack={videoTrack}
        />
        {toastVisible && toastMessage ? (
          <div className="absolute left-2 right-2 flex justify-center z-10" style={{ bottom: 16 }}>
            <div className="mx-auto bg-black/20 backdrop-blur-xl text-white rounded-2xl px-3 py-2 text-sm text-center max-w-[90%] overflow-hidden">
              <div className="line-clamp-4">{toastMessage}</div>
            </div>
          </div>
        ) : null}
      </div>

      {!compactLayout && (
        <CallControlsBar
          message={message}
          onMessageChange={setMessage}
          onSendMessage={handleSendMessage}
          micEnabled={micEnabled}
          micPending={micPending}
          onToggleMic={() => toggleMic()}
          onHangUp={onHangUp}
        />
      )}

      {compactLayout && (
        <Button
          size="default"
          variant="secondary"
          onClick={() => {
            room.disconnect().catch(() => {});
            onHangUp();
          }}
        >
          Calling… (tap to cancel)
        </Button>
      )}

      <LiveKitAvatarReadyWatcher onReady={() => setAvatarJoined(true)} />
      <RoomAudioRenderer />
    </div>
  );
}

export interface AgentCallUIProps {
  token?: string | null;
  serverUrl?: string | null;
  customActiveWidth?: number;
  customActiveHeight?: number;
  placeholderVideoUrl?: string | null;
  className?: string;
}

export default function AgentCallUI({
  token: tokenProp,
  serverUrl: serverUrlProp,
  customActiveWidth,
  customActiveHeight,
  placeholderVideoUrl,
  className,
}: AgentCallUIProps) {
  const [tokenState, setTokenState] = useState<{ token: string; serverUrl: string } | null>(null);
  const [activeSize, setActiveSize] = useState({
    width: customActiveWidth ?? 320,
    height: customActiveHeight ?? 480,
  });

  const token = tokenProp ?? tokenState?.token ?? null;
  const serverUrl = serverUrlProp ?? tokenState?.serverUrl ?? null;

  const activeWidth = customActiveWidth ?? activeSize.width;
  const activeHeight = customActiveHeight ?? activeSize.height;

  useEffect(() => {
    if (customActiveWidth !== undefined && customActiveHeight !== undefined) return;
    const calc = () => {
      if (typeof window === "undefined") return;
      const headerHeight = 24;
      const isMobile = window.innerWidth < 640;
      const bottomPadding = isMobile ? 140 : 72;
      const available = window.innerHeight - headerHeight - bottomPadding;
      const maxHeight = Math.floor(available * 0.96);
      const w = Math.floor(maxHeight * WIDGET_ASPECT_RATIO);
      setActiveSize({ width: w, height: maxHeight });
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, [customActiveWidth, customActiveHeight]);

  const [settingsPassword, setSettingsPassword] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const handleStartCall = useCallback(async (opts: { password: string; model: string }) => {
    setStartError(null);
    setStarting(true);
    try {
      const res = await fetch("/api/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        serverUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.serverUrl) {
        setStartError(data.error ?? `Couldn't start the call (error ${res.status})`);
        return;
      }
      setTokenState({ token: data.token, serverUrl: data.serverUrl });
    } catch (e) {
      console.error(e);
      setStartError("Couldn't reach the server. Check your connection.");
    } finally {
      setStarting(false);
    }
  }, []);

  const handleDisconnected = useCallback(() => {
    setTokenState(null);
  }, []);

  const handleHangUp = useCallback(() => {
    setTokenState(null);
  }, []);

  const handleAvatarDisconnected = useCallback(() => {
    setTokenState(null);
  }, []);

  const handleNoAnswer = useCallback(() => {
    setTokenState(null);
    setStartError("She didn't pick up. Try again, or pick a different model or voice.");
  }, []);

  const placeholderVideo = placeholderVideoUrl ?? DEFAULT_PLACEHOLDER_VIDEO;

  if (settingsPassword !== null && (!token || !serverUrl)) {
    return <SettingsPanel password={settingsPassword} onClose={() => setSettingsPassword(null)} />;
  }

  if (!token || !serverUrl) {
    return (
      <PreJoinPreview
        onOpenSettings={setSettingsPassword}
        placeholderVideo={placeholderVideo}
        onStartCall={handleStartCall}
        error={startError}
        busy={starting}
        className={className}
      />
    );
  }

  return (
    <div className={cn("flex flex-col items-stretch w-full", className)}>
      <LiveKitRoom
        token={token}
        serverUrl={serverUrl}
        connect
        audio={false}
        video={false}
        onDisconnected={handleDisconnected}
        style={{ height: "100%" }}
      >
        <ActiveCallPanel
          activeWidth={activeWidth}
          activeHeight={activeHeight}
          placeholderVideoUrl={placeholderVideo}
          onAvatarDisconnected={handleAvatarDisconnected}
          onHangUp={handleHangUp}
          onNoAnswer={handleNoAnswer}
        />
      </LiveKitRoom>
    </div>
  );
}
