import { describe, expect, it } from "vitest";
import {
  buildWorkoutSteps,
  estimateWorkoutsSeconds,
  type PlayerItem,
  type PlayerWorkout,
} from "./workout-player-utils";

const item = (overrides: Partial<PlayerItem> = {}): PlayerItem => ({
  id: "item-1",
  name: "סקוואט",
  description: null,
  image_url: null,
  video_url: null,
  durationSeconds: 20,
  restAfterSeconds: 10,
  sets: 1,
  ...overrides,
});

const workout = (items: PlayerItem[], name = "אימון"): PlayerWorkout => ({
  id: name,
  name,
  items,
});

describe("workout player steps", () => {
  it("repeats an exercise for every set and rests between sets", () => {
    const steps = buildWorkoutSteps([workout([item({ sets: 3 })])]);
    expect(steps.map((step) => step.type)).toEqual([
      "exercise",
      "rest",
      "exercise",
      "rest",
      "exercise",
    ]);
    expect(steps.filter((step) => step.type === "exercise").map((step) => step.setNumber)).toEqual([
      1, 2, 3,
    ]);
    expect(estimateWorkoutsSeconds([workout([item({ sets: 3 })])])).toBe(80);
  });

  it("rests after the last set when another exercise follows", () => {
    const steps = buildWorkoutSteps([
      workout([item({ sets: 2 }), item({ id: "item-2", name: "שכיבות סמיכה" })]),
    ]);
    expect(steps.map((step) => step.type)).toEqual([
      "exercise",
      "rest",
      "exercise",
      "rest",
      "exercise",
    ]);
  });

  it("connects workouts in a series without adding a final rest", () => {
    const workouts = [
      workout([item()], "אימון א"),
      workout([item({ id: "item-2" })], "אימון ב"),
    ];
    const steps = buildWorkoutSteps(workouts);
    expect(steps.map((step) => [step.type, step.workoutIndex])).toEqual([
      ["exercise", 0],
      ["rest", 0],
      ["exercise", 1],
    ]);
    expect(estimateWorkoutsSeconds(workouts)).toBe(50);
  });
});
