-- AlterTable
ALTER TABLE "DataImportJob" ADD COLUMN     "autoCommit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "error" TEXT;

