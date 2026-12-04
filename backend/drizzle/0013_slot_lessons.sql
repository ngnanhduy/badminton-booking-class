-- Lessons per slot: what each class of a week teaches (slot label → text), entered by admins
-- on the lessons tab. Existing weeks start with no lessons.
ALTER TABLE "weeks" ADD COLUMN "slot_lessons" jsonb DEFAULT '{}'::jsonb NOT NULL;
