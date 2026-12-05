-- Custom migration: Drizzle's schema API cannot express exclusion constraints.
--
-- No two active appointments may overlap in time. Each appointment is turned
-- into a time range [starts_at, ends_at) and the GiST index rejects any new
-- row whose range overlaps (&&) an existing one. The range is half-open, so
-- 10:00-10:30 and 10:30-11:00 do not collide.
--
-- Only `pending` and `confirmed` appointments hold their slot; cancelled,
-- completed and no-show ones are ignored, so a cancelled slot can be rebooked.
--
-- Because the database enforces it, two patients booking the same slot at the
-- same moment cannot both succeed: the second insert fails with error 23P01
-- (exclusion_violation), whatever the application code does.
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (tstzrange("starts_at", "ends_at", '[)') WITH &&)
  WHERE ("status" IN ('pending', 'confirmed'));
