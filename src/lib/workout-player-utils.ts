export type PlayerItem = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  video_url: string | null;
  durationSeconds: number;
  restAfterSeconds: number;
  sets: number;
};

export type PlayerWorkout = {
  id: string;
  name: string;
  items: PlayerItem[];
};

export type PlayerStep = {
  type: "exercise" | "rest";
  workoutIndex: number;
  itemIndex: number;
  setNumber: number;
  totalSets: number;
};

export function normalizeSets(value: number | null | undefined) {
  const sets = Math.floor(value ?? 1);
  return Number.isFinite(sets) && sets > 0 ? sets : 1;
}

// A set is followed by its rest whenever another set, exercise or workout follows.
// This keeps the same rest setting useful both between sets and between exercises.
export function buildWorkoutSteps(workouts: PlayerWorkout[]): PlayerStep[] {
  const steps: PlayerStep[] = [];

  workouts.forEach((workout, workoutIndex) => {
    workout.items.forEach((item, itemIndex) => {
      const totalSets = normalizeSets(item.sets);
      for (let setNumber = 1; setNumber <= totalSets; setNumber += 1) {
        steps.push({ type: "exercise", workoutIndex, itemIndex, setNumber, totalSets });
        const hasFollowingStep =
          setNumber < totalSets ||
          itemIndex < workout.items.length - 1 ||
          workoutIndex < workouts.length - 1;
        if (hasFollowingStep && item.restAfterSeconds > 0) {
          steps.push({ type: "rest", workoutIndex, itemIndex, setNumber, totalSets });
        }
      }
    });
  });

  return steps;
}

export function stepDurationSeconds(step: PlayerStep, workouts: PlayerWorkout[]) {
  const item = workouts[step.workoutIndex]?.items[step.itemIndex];
  if (!item) return 0;
  return step.type === "exercise" ? item.durationSeconds : item.restAfterSeconds;
}

export function estimateWorkoutsSeconds(workouts: PlayerWorkout[]) {
  return buildWorkoutSteps(workouts).reduce(
    (total, step) => total + stepDurationSeconds(step, workouts),
    0,
  );
}

export function countdownWord(seconds: number) {
  const words: Record<number, string> = {
    1: "אחת",
    2: "שתיים",
    3: "שלוש",
    4: "ארבע",
    5: "חמש",
  };
  return words[seconds] ?? String(seconds);
}
