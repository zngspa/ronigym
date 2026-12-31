ALTER TABLE public.workout_plan_items
  ADD COLUMN sets INTEGER NOT NULL DEFAULT 1;

CREATE TABLE public.workout_series (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workout_series TO authenticated;
GRANT ALL ON public.workout_series TO service_role;
ALTER TABLE public.workout_series ENABLE ROW LEVEL SECURITY;
CREATE POLICY "coach workout_series all" ON public.workout_series FOR ALL USING (auth.uid() = coach_id) WITH CHECK (auth.uid() = coach_id);
CREATE TRIGGER trg_workout_series_updated BEFORE UPDATE ON public.workout_series FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.workout_series_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id UUID NOT NULL REFERENCES auth.users ON DELETE CASCADE,
  series_id UUID NOT NULL REFERENCES public.workout_series ON DELETE CASCADE,
  workout_plan_id UUID NOT NULL REFERENCES public.workout_plans ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (series_id, workout_plan_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workout_series_items TO authenticated;
GRANT ALL ON public.workout_series_items TO service_role;
ALTER TABLE public.workout_series_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "coach workout_series_items all" ON public.workout_series_items FOR ALL
  USING (auth.uid() = coach_id)
  WITH CHECK (
    auth.uid() = coach_id
    AND EXISTS (
      SELECT 1 FROM public.workout_series s
      WHERE s.id = series_id AND s.coach_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1 FROM public.workout_plans p
      WHERE p.id = workout_plan_id AND p.coach_id = auth.uid()
    )
  );

CREATE INDEX idx_workout_series_coach ON public.workout_series(coach_id);
CREATE INDEX idx_workout_series_items_series ON public.workout_series_items(series_id, position);
CREATE INDEX idx_workout_series_items_plan ON public.workout_series_items(workout_plan_id);
CREATE INDEX idx_workout_series_items_coach ON public.workout_series_items(coach_id);