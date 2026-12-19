-- AlterTable
ALTER TABLE "audit"."AiDraft" ADD COLUMN     "edited" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "generatedByAi" BOOLEAN NOT NULL DEFAULT true;
