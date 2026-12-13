-- CreateTable
CREATE TABLE "Cancellation" (
    "rideId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "safety" BOOLEAN NOT NULL,
    "reviewedBy" TEXT,
    "holdUntil" TIMESTAMP(3),

    CONSTRAINT "Cancellation_pkey" PRIMARY KEY ("rideId")
);

-- CreateIndex
CREATE INDEX "Cancellation_actorId_createdAt_idx" ON "Cancellation"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Cancellation" ADD CONSTRAINT "Cancellation_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "Ride"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cancellation" ADD CONSTRAINT "Cancellation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
