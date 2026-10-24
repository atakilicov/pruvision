-- AlterTable
ALTER TABLE "InstitutionSettings" ADD COLUMN     "timeZone" TEXT NOT NULL DEFAULT 'Europe/Istanbul';

-- CreateIndex
CREATE UNIQUE INDEX "AttendanceSession_slotId_startsAt_key" ON "AttendanceSession"("slotId", "startsAt");

