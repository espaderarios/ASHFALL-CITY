
import { useEffect, useRef, useState, useCallback } from "react";
import { assetUrl } from "../game/core/assetUrl";

export interface IntroDialogueLine {
  startFrame: number;
  endFrame: number;
  speaker: string;
  text: string;
  audioSrc: string;
}

// Dmitri's first-person background story.
// 5 FPS | Frames 0-200 | 40.2 seconds
export const INTRO_DIALOGUE_LINES: IntroDialogueLine[] = [
  {
    startFrame: 0,
    endFrame: 49,
    speaker: "DMITRI",
    text: "I wasn't born in Ashfall City. I came from a small industrial town where the factory provided work and kept most families going.",
    audioSrc: "/assets/audio/introdialogue/01-leaving-home.mp3",
  },
  {
    startFrame: 50,
    endFrame: 99,
    speaker: "DMITRI",
    text: "Then the factory closed. The machines went silent, people lost their jobs, and my savings slowly ran out. There was nothing left for me there.",
    audioSrc: "/assets/audio/introdialogue/02-factory-closes.mp3",
  },
  {
    startFrame: 100,
    endFrame: 149,
    speaker: "DMITRI",
    text: "That's when I heard about Ashfall City. They said the harbor was still busy and there were opportunities for those willing to take a chance.",
    audioSrc: "/assets/audio/introdialogue/03-rumors-of-ashfall.mp3",
  },
  {
    startFrame: 150,
    endFrame: 200,
    speaker: "DMITRI",
    text: "I knew the city had its dangers, but staying meant having nothing. So I packed my things, bought a one-way ticket, and headed for Ashfall City.",
    audioSrc: "/assets/audio/introdialogue/04-the-departure.mp3",
  },
];

export function getIntroDialogueForFrame(
  frame: number
): IntroDialogueLine | null {
  return (
    INTRO_DIALOGUE_LINES.find(
      (line) =>
        frame >= line.startFrame &&
        frame <= line.endFrame
    ) ?? null
  );
}

interface IntroDialogueProps {
  line: IntroDialogueLine | null;
}

export function IntroDialogue({ line }: IntroDialogueProps) {
  const audioRef = useRef<HTMLAudioElement>(null);

  const lastPlayedRef = useRef<string | null>(null);

  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  // Plays the audio belonging to the active dialogue.
  const playDialogue = useCallback(
    (target: IntroDialogueLine) => {
      const audio = audioRef.current;

      if (!audio) return;

      const dialogueKey =
        `${target.startFrame}:${target.audioSrc}`;

      // Do not restart the same dialogue.
      if (lastPlayedRef.current === dialogueKey) return;

      audio.pause();

      audio.src = assetUrl(target.audioSrc);
      audio.currentTime = 0;

      lastPlayedRef.current = dialogueKey;
      setAudioError(null);

      audio.load();

      // ACTUAL AUDIO PLAYBACK
      audio.play().catch((error: unknown) => {
        // Switching lines or muting interrupts a pending play(); that is not
        // a failure.
        if (error instanceof DOMException && error.name === "AbortError") return;

        console.error("Intro narration playback failed:", error);

        lastPlayedRef.current = null;

        setAudioError(
          "Unable to play narration. Check the MP3 file path."
        );

        setVoiceEnabled(false);
      });
    },
    []
  );

  // Detect changes in the animation dialogue.
  useEffect(() => {
    const audio = audioRef.current;

    if (!audio) return;

    // Stop when no dialogue is active.
    if (!line) {
      audio.pause();
      audio.currentTime = 0;

      lastPlayedRef.current = null;
      return;
    }

    // Only play when narration has been enabled.
    if (!voiceEnabled) return;

    // Start the new dialogue.
    playDialogue(line);

  }, [
    line?.startFrame,
    line?.audioSrc,
    voiceEnabled,
    playDialogue,
  ]);

  // Stop audio when the component is removed.
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // User must click to enable browser audio.
  function enableNarration() {
    setAudioError(null);
    setVoiceEnabled(true);

    // Play the currently active dialogue immediately.
    if (line) {
      playDialogue(line);
    }
  }

  // Mute narration.
  function muteNarration() {
    setVoiceEnabled(false);

    lastPlayedRef.current = null;

    const audio = audioRef.current;

    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }

  return (
    <>
      {/* Audio player */}
      <audio
        ref={audioRef}
        preload="auto"
        onError={() => {
          const audio = audioRef.current;

          console.error(
            "Audio file loading error:",
            audio?.currentSrc,
            audio?.error
          );

          setAudioError(
            `Unable to load narration: ${audio?.currentSrc ?? "Unknown audio file"}`
          );

          lastPlayedRef.current = null;
          setVoiceEnabled(false);
        }}
      />

      {/* Narration controls */}
      <div className="intro-narration-controls">
        {!voiceEnabled ? (
          <button
            type="button"
            onClick={enableNarration}
            className="intro-narration__button"
          >
            Enable Narration
          </button>
        ) : (
          <button
            type="button"
            onClick={muteNarration}
            className="intro-narration__button"
          >
            Mute Narration
          </button>
        )}
      </div>

      {/* Dialogue display */}
      {line && (
        <section
          className="intro-dialogue"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <span className="intro-dialogue__speaker">
            {line.speaker}
          </span>

          <p className="intro-dialogue__text">
            {line.text}
          </p>
        </section>
      )}

      {/* Audio error display */}
      {audioError && (
        <p className="intro-audio-error" role="alert">
          {audioError}
        </p>
      )}
    </>
  );
}
