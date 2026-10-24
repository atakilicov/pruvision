-- AlterTable
ALTER TABLE "AttendanceRecord" ADD COLUMN     "anonymisedAt" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "AttendanceRecord_institutionId_createdAt_idx" ON "AttendanceRecord"("institutionId", "createdAt");

