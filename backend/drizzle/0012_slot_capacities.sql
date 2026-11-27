-- Places per slot: a week's "capacity" becomes the default for its slots, and each slot can
-- have its own limit (slot label → places). Existing weeks start with no per-slot limits, so
-- every slot keeps using the week's capacity as before.
ALTER TABLE "weeks" ADD COLUMN "slot_capacities" jsonb DEFAULT '{}'::jsonb NOT NULL;
