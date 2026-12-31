import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  X,
  Dumbbell,
  PartyPopper,
  Music2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  buildWorkoutSteps,
  countdownWord,
  stepDurationSeconds,
  type PlayerItem,
  type PlayerWorkout,
} from "@/lib/workout-player-utils";

export type { PlayerItem, PlayerWorkout } from "@/lib/workout-player-utils";

function fmtTime(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MUSIC_NOTES = [196, 246.94, 293.66, 246.94, 220, 261.63, 329.63, 261.63] as const;

export function WorkoutPlayer({
  planName,
  items,
  workouts,
  onClose,
}: {
  planName: string;
  items: PlayerItem[];
  workouts?: PlayerWorkout[];
  onClose: () => void;
}) {
  const workoutList = useRef<PlayerWorkout[]>(
    workouts && workouts.length > 0
      ? workouts
      : [{ id: "single-workout", name: planName, items }],
  ).current;
  const steps = useRef(buildWorkoutSteps(workoutList)).current;
  const [started, setStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const [finished, setFinished] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);

  const endTimeRef = useRef<number>(0);
  const totalMsRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const musicTimerRef = useRef<number | null>(null);
  const musicStepRef = useRef(0);
  const lastSpokenSecondRef = useRef<number | null>(null);

  const step = steps[stepIndex];
  const workout = step ? workoutList[step.workoutIndex] : undefined;
  const item = step && workout ? workout.items[step.itemIndex] : undefined;
  const stepTotalSeconds = step ? stepDurationSeconds(step, workoutList) : 0;
  const nextStep = step?.type === "rest" ? steps[stepIndex + 1] : undefined;
  const nextWorkout = nextStep ? workoutList[nextStep.workoutIndex] : undefined;
  const nextItem = nextStep && nextWorkout ? nextWorkout.items[nextStep.itemIndex] : undefined;

  const totalExerciseSteps = steps.filter((s) => s.type === "exercise").length;
  const doneCount =
    steps.slice(0, stepIndex).filter((s) => s.type === "exercise").length +
    (step?.type === "rest" ? 1 : 0);

  const getAudioContext = () => {
    if (typeof window === "undefined") return null;
    const AudioContextCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioContextRef.current) audioContextRef.current = new AudioContextCtor();
    const context = audioContextRef.current;
    if (context.state === "suspended") void context.resume();
    return context;
  };

  const playTone = (
    frequency: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine",
    delay = 0,
  ) => {
    const context = getAudioContext();
    if (!context) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(volume, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration);
  };

  const playStartSound = () => {
    playTone(520, 0.12, 0.12);
    playTone(780, 0.2, 0.12, "sine", 0.12);
  };

  const playEndSound = () => {
    playTone(740, 0.14, 0.14);
    playTone(420, 0.28, 0.14, "sine", 0.14);
  };

  const stopMusic = () => {
    if (musicTimerRef.current !== null) {
      window.clearInterval(musicTimerRef.current);
      musicTimerRef.current = null;
    }
  };

  const startMusic = () => {
    if (!musicEnabled || musicTimerRef.current !== null) return;
    if (!getAudioContext()) return;
    const playNextNote = () => {
      const note = MUSIC_NOTES[musicStepRef.current % MUSIC_NOTES.length] ?? 220;
      playTone(note, 0.75, 0.025, "triangle");
      if (musicStepRef.current % 4 === 0) {
        playTone(note / 2, 1.4, 0.018, "sine");
      }
      musicStepRef.current += 1;
    };
    playNextNote();
    musicTimerRef.current = window.setInterval(playNextNote, 900);
  };

  const cancelSpeech = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const speak = (text: string, interrupt = false) => {
    if (
      !voiceEnabled ||
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      return;
    }
    if (interrupt) window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "he-IL";
    utterance.rate = 1.05;
    const hebrewVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("he"));
    if (hebrewVoice) utterance.voice = hebrewVoice;
    window.speechSynthesis.speak(utterance);
  };

  const closePlayer = () => {
    stopMusic();
    cancelSpeech();
    onClose();
  };

  const goToStep = (index: number, autoStart = true, interruptSpeech = true) => {
    if (index >= steps.length) {
      setFinished(true);
      setRunning(false);
      stopMusic();
      setElapsedSeconds(Math.round((Date.now() - startedAtRef.current) / 1000));
      speak("האימון הסתיים");
      return;
    }
    const nextStep = steps[index];
    if (!nextStep) return;
    const nextWorkout = workoutList[nextStep.workoutIndex];
    const nextItem = nextWorkout?.items[nextStep.itemIndex];
    if (!nextItem) return;

    if (interruptSpeech) cancelSpeech();
    const totalSeconds = stepDurationSeconds(nextStep, workoutList);
    setStepIndex(index);
    setRemainingMs(totalSeconds * 1000);
    totalMsRef.current = totalSeconds * 1000;
    endTimeRef.current = Date.now() + totalSeconds * 1000;
    lastSpokenSecondRef.current = null;
    setRunning(autoStart);

    if (!autoStart) return;
    if (nextStep.type === "exercise") {
      playStartSound();
      const setText =
        nextStep.totalSets > 1 ? `, סט ${nextStep.setNumber} מתוך ${nextStep.totalSets}` : "";
      speak(`התחל ${nextItem.name}${setText}`);
    } else {
      playTone(360, 0.18, 0.07, "triangle");
      const followingStep = steps[index + 1];
      const followingWorkout = followingStep ? workoutList[followingStep.workoutIndex] : undefined;
      const followingItem = followingStep && followingWorkout
        ? followingWorkout.items[followingStep.itemIndex]
        : undefined;
      speak(`מנוחה${followingItem ? `. הבא: ${followingItem.name}` : ""}`);
    }
  };

  const start = () => {
    if (steps.length === 0) return;
    setStarted(true);
    setFinished(false);
    startedAtRef.current = Date.now();
    goToStep(0, true);
  };

  const togglePause = () => {
    if (running) {
      setRunning(false);
      stopMusic();
      cancelSpeech();
    } else {
      endTimeRef.current = Date.now() + remainingMs;
      setRunning(true);
      speak("ממשיכים", true);
    }
  };

  const skip = () => goToStep(stepIndex + 1, true);

  const back = () => {
    if (!step) return;
    if (step.type === "rest") {
      const currentExerciseIndex = steps.findIndex(
        (candidate) =>
          candidate.type === "exercise" &&
          candidate.workoutIndex === step.workoutIndex &&
          candidate.itemIndex === step.itemIndex &&
          candidate.setNumber === step.setNumber,
      );
      goToStep(currentExerciseIndex >= 0 ? currentExerciseIndex : stepIndex, true);
      return;
    }
    let previousExerciseIndex = -1;
    for (let index = stepIndex - 1; index >= 0; index -= 1) {
      if (steps[index]?.type === "exercise") {
        previousExerciseIndex = index;
        break;
      }
    }
    goToStep(previousExerciseIndex >= 0 ? previousExerciseIndex : stepIndex, true);
  };

  const finishNow = () => {
    setFinished(true);
    setRunning(false);
    stopMusic();
    cancelSpeech();
    setElapsedSeconds(Math.round((Date.now() - startedAtRef.current) / 1000));
    speak("האימון הסתיים", true);
  };

  useEffect(() => {
    if (started && running && !finished && musicEnabled) {
      startMusic();
    } else {
      stopMusic();
    }
    // The audio helpers intentionally use the latest player state from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, running, finished, musicEnabled]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const remaining = Math.max(0, endTimeRef.current - Date.now());
      setRemainingMs(remaining);
      const seconds = Math.ceil(remaining / 1000);
      if (seconds > 0 && seconds <= 5 && seconds !== lastSpokenSecondRef.current) {
        lastSpokenSecondRef.current = seconds;
        speak(countdownWord(seconds), true);
      }
      if (remaining <= 0) {
        playEndSound();
        speak("סיום", true);
        goToStep(stepIndex + 1, true, false);
      }
    };
    const interval = window.setInterval(tick, 100);
    return () => window.clearInterval(interval);
    // The timer uses the step and audio helpers from the current render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, stepIndex, voiceEnabled]);

  useEffect(() => {
    return () => {
      stopMusic();
      cancelSpeech();
      if (audioContextRef.current) void audioContextRef.current.close();
    };
    // Clean up the audio context only when the player unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const fraction = totalMsRef.current > 0 ? remainingMs / totalMsRef.current : 0;
  const isRest = step?.type === "rest";

  const RADIUS = 100;
  const CIRC = 2 * Math.PI * RADIUS;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col text-white transition-colors duration-500 ${
        finished ? "bg-emerald-700" : isRest ? "bg-slate-700" : "bg-slate-900"
      }`}
    >
      <div className="flex items-center justify-between gap-2 p-4">
        <div className="min-w-0">
          <div className="text-sm opacity-80 truncate">{planName}</div>
          {workoutList.length > 1 && started && !finished && step && (
            <div className="text-xs opacity-60 truncate">
              אימון {step.workoutIndex + 1} מתוך {workoutList.length}: {workout?.name}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="icon"
            variant="ghost"
            className="text-white hover:bg-white/10"
            onClick={() => setMusicEnabled((enabled) => !enabled)}
            aria-label={musicEnabled ? "כבה מוזיקת רקע" : "הפעל מוזיקת רקע"}
            aria-pressed={musicEnabled}
            title={musicEnabled ? "כבה מוזיקת רקע" : "הפעל מוזיקת רקע"}
          >
            <Music2 className="h-5 w-5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="text-white hover:bg-white/10"
            onClick={() => {
              if (voiceEnabled) cancelSpeech();
              setVoiceEnabled((enabled) => !enabled);
            }}
            aria-label={voiceEnabled ? "כבה הקראה קולית" : "הפעל הקראה קולית"}
            aria-pressed={voiceEnabled}
            title={voiceEnabled ? "כבה הקראה קולית" : "הפעל הקראה קולית"}
          >
            {voiceEnabled ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="text-white hover:bg-white/10"
            onClick={closePlayer}
            aria-label="סגור אימון"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {started && !finished && (
        <div className="px-4">
          <Progress value={(doneCount / Math.max(totalExerciseSteps, 1)) * 100} className="h-1.5" />
          <div className="text-xs opacity-70 mt-1 text-center">
            {doneCount} מתוך {totalExerciseSteps} סטים
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col items-center justify-center gap-6 p-6 overflow-y-auto">
        {!started ? (
          <div className="text-center space-y-6 max-w-sm">
            <Dumbbell className="h-14 w-14 mx-auto opacity-80" />
            <div>
              <div className="text-2xl font-bold">{planName}</div>
              <div className="text-sm opacity-70 mt-1">
                {workoutList.length > 1
                  ? `${workoutList.length} אימונים · ${totalExerciseSteps} סטים`
                  : `${items.length} תרגילים · ${totalExerciseSteps} סטים`}
              </div>
            </div>
            <Button
              size="lg"
              className="bg-white text-slate-900 hover:bg-white/90 gap-2 px-8"
              onClick={start}
              disabled={steps.length === 0}
            >
              <Play className="h-5 w-5" /> התחל אימון
            </Button>
            <p className="text-xs opacity-60">
              ההקראה משתמשת בקול העברי של המכשיר. אפשר לכבות מוזיקה או הקראה למעלה.
            </p>
          </div>
        ) : finished ? (
          <div className="text-center space-y-4">
            <PartyPopper className="h-14 w-14 mx-auto" />
            <div className="text-3xl font-bold">
              {workoutList.length > 1 ? "סדרת האימונים הסתיימה!" : "האימון הסתיים!"}
            </div>
            <div className="text-lg opacity-90">זמן כולל: {fmtTime(elapsedSeconds)}</div>
            <Button size="lg" variant="secondary" className="mt-4" onClick={closePlayer}>
              סגור
            </Button>
          </div>
        ) : (
          <>
            {isRest ? (
              <div className="text-xl font-semibold opacity-90">מנוחה</div>
            ) : (
              <div className="text-xs uppercase tracking-wide opacity-60">
                תרגיל {(step?.itemIndex ?? 0) + 1} · סט {step?.setNumber ?? 1} מתוך{" "}
                {step?.totalSets ?? 1}
              </div>
            )}

            <div className="text-2xl md:text-3xl font-bold text-center">
              {isRest ? `הבא: ${nextItem?.name ?? ""}` : item?.name}
            </div>
            {isRest && nextStep && nextStep.workoutIndex !== step?.workoutIndex && (
              <div className="text-sm opacity-75 text-center">
                אימון הבא: {nextWorkout?.name}
              </div>
            )}

            {!isRest && item?.video_url ? (
              <video
                src={item.video_url}
                className="h-40 w-40 md:h-56 md:w-56 object-cover rounded-2xl shadow-lg"
                autoPlay
                muted
                loop
                playsInline
              />
            ) : (
              !isRest &&
              item?.image_url && (
                <img
                  src={item.image_url}
                  alt={item.name}
                  className="h-40 w-40 md:h-56 md:w-56 object-cover rounded-2xl shadow-lg"
                />
              )
            )}
            {!isRest && item?.description && (
              <div className="text-sm md:text-base opacity-80 text-center max-w-md">
                {item.description}
              </div>
            )}

            <div className="relative h-56 w-56 grid place-items-center">
              <svg className="absolute inset-0 -rotate-90" viewBox="0 0 220 220">
                <circle
                  cx="110"
                  cy="110"
                  r={RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.15)"
                  strokeWidth="10"
                />
                <circle
                  cx="110"
                  cy="110"
                  r={RADIUS}
                  fill="none"
                  stroke="white"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={CIRC}
                  strokeDashoffset={CIRC * (1 - fraction)}
                  style={{ transition: "stroke-dashoffset 100ms linear" }}
                />
              </svg>
              <div className="text-5xl font-bold tabular-nums">{fmtTime(remainingSeconds)}</div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <Button
                size="icon"
                variant="ghost"
                className="text-white hover:bg-white/10 h-12 w-12"
                onClick={back}
                disabled={stepIndex === 0}
                aria-label="חזור לסט הקודם"
              >
                <SkipBack className="h-5 w-5" />
              </Button>
              <Button
                size="icon"
                className="bg-white text-slate-900 hover:bg-white/90 h-16 w-16"
                onClick={togglePause}
                aria-label={running ? "השהה אימון" : "המשך אימון"}
              >
                {running ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="text-white hover:bg-white/10 h-12 w-12"
                onClick={skip}
                aria-label="דלג לסט הבא"
              >
                <SkipForward className="h-5 w-5" />
              </Button>
            </div>
            <Button variant="link" className="text-white/70" onClick={finishNow}>
              סיים אימון
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
