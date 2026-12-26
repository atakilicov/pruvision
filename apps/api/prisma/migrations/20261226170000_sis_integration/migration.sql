-- CreateEnum
CREATE TYPE "SisProvider" AS ENUM ('EDUMETRICS');

-- CreateEnum
CREATE TYPE "SisSyncTrigger" AS ENUM ('MANUAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "SisSyncStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED', 'NEEDS_CONFIRMATION');

-- CreateEnum
CREATE TYPE "SisPushStatus" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');

-- CreateTable
CREATE TABLE "SisConnection" (
    "institutionId" UUID NOT NULL,
    "provider" "SisProvider" NOT NULL DEFAULT 'EDUMETRICS',
    "baseUrl" TEXT NOT NULL,
    "apiKey" BYTEA NOT NULL,
    "apiKeyPrefix" TEXT NOT NULL,
    "studentEmailTemplate" TEXT NOT NULL,
    "syncHourLocal" INTEGER NOT NULL DEFAULT 4,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "inviteNewMembers" BOOLEAN NOT NULL DEFAULT false,
    "lastCheckedAt" TIMESTAMPTZ(3),
    "lastError" TEXT,
    "lastScheduledSyncOn" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SisConnection_pkey" PRIMARY KEY ("institutionId")
);

-- CreateTable
CREATE TABLE "SisTermLink" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "sisYear" INTEGER NOT NULL,
    "sisSemester" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SisTermLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SisSectionLink" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "termLinkId" UUID NOT NULL,
    "sectionKey" TEXT NOT NULL,
    "courseId" UUID NOT NULL,
    "createdBySync" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SisSectionLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SisEnrolment" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "studentUserId" UUID NOT NULL,
    "sectionKey" TEXT NOT NULL,
    "studentNo" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SisEnrolment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SisSyncRun" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "trigger" "SisSyncTrigger" NOT NULL,
    "status" "SisSyncStatus" NOT NULL DEFAULT 'RUNNING',
    "startedByUserId" UUID,
    "startedAt" TIMESTAMPTZ(3) NOT NULL,
    "finishedAt" TIMESTAMPTZ(3),
    "counts" JSONB,
    "issues" JSONB,
    "error" TEXT,

    CONSTRAINT "SisSyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SisPush" (
    "sessionId" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "courseId" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "dirty" BOOLEAN NOT NULL DEFAULT true,
    "status" "SisPushStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL,
    "lastAttemptAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "deliveredRevision" INTEGER,
    "skippedRecords" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SisPush_pkey" PRIMARY KEY ("sessionId")
);

-- CreateIndex
CREATE UNIQUE INDEX "SisTermLink_institutionId_sisYear_sisSemester_key" ON "SisTermLink"("institutionId", "sisYear", "sisSemester");

-- CreateIndex
CREATE UNIQUE INDEX "SisTermLink_termId_key" ON "SisTermLink"("termId");

-- CreateIndex
CREATE INDEX "SisSectionLink_courseId_idx" ON "SisSectionLink"("courseId");

-- CreateIndex
CREATE UNIQUE INDEX "SisSectionLink_institutionId_sectionKey_key" ON "SisSectionLink"("institutionId", "sectionKey");

-- CreateIndex
CREATE INDEX "SisEnrolment_institutionId_active_idx" ON "SisEnrolment"("institutionId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "SisEnrolment_courseId_studentUserId_key" ON "SisEnrolment"("courseId", "studentUserId");

-- CreateIndex
CREATE INDEX "SisSyncRun_institutionId_startedAt_idx" ON "SisSyncRun"("institutionId", "startedAt");

-- CreateIndex
CREATE INDEX "SisPush_dirty_status_nextAttemptAt_idx" ON "SisPush"("dirty", "status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "SisPush_institutionId_status_idx" ON "SisPush"("institutionId", "status");

-- AddForeignKey
ALTER TABLE "SisSectionLink" ADD CONSTRAINT "SisSectionLink_termLinkId_fkey" FOREIGN KEY ("termLinkId") REFERENCES "SisTermLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

