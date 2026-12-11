ALTER TABLE "Motorcycle"
  ADD COLUMN "needsReview" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "retiredAt" TIMESTAMP(3);
ALTER TABLE "DriverApplication"
  ADD COLUMN "withdrawnAt" TIMESTAMP(3),
  ADD COLUMN "vehicleSnapshot" JSONB;

UPDATE "DriverApplication" AS application
SET "vehicleSnapshot" = jsonb_build_object('model', model."label", 'color', bike."color", 'plate', bike."plate")
FROM "Motorcycle" AS bike
JOIN "MotorcycleModel" AS model ON model."id" = bike."modelId"
WHERE application."motorcycleId" = bike."id";

ALTER TABLE "DriverApplication" ALTER COLUMN "vehicleSnapshot" SET NOT NULL;

UPDATE "Motorcycle" AS bike
SET "needsReview" = COALESCE((
  SELECT application."status" <> 'approved'
  FROM "DriverApplication" AS application
  WHERE application."motorcycleId" = bike."id"
  ORDER BY application."createdAt" DESC, application."id" DESC
  LIMIT 1
), true);
