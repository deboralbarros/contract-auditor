-- The "audit" schema is created (and owned by the app role) by db/source/00_init.sql.

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('REGIONAL_AUDITOR', 'REGIONAL_MANAGER', 'CORPORATE_AUDITOR');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ExceptionStatus" AS ENUM ('OPEN', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DecisionOutcome" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RejectionReason" AS ENUM ('FALSE_POSITIVE', 'MISSING_DOCUMENT', 'RULE_NOT_APPLICABLE', 'DATA_ERROR', 'OTHER');

-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('GENERATING', 'READY', 'FAILED', 'FALLBACK', 'APPROVED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "regional" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Contract" (
    "code" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "regional" TEXT NOT NULL,
    "startDate" DATE,
    "originalEnd" DATE,
    "extensionEnd" DATE,
    "effectiveEnd" DATE,
    "terminationCutoff" DATE,
    "ceilingCents" DECIMAL(18,0) NOT NULL,
    "addendaCents" DECIMAL(18,0) NOT NULL,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "ingestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "ContractEvent" (
    "id" SERIAL NOT NULL,
    "contractCode" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" DECIMAL(18,0),
    "source" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "ContractEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceVersion" (
    "id" SERIAL NOT NULL,
    "contractCode" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "unitCents" DECIMAL(18,0) NOT NULL,
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "addendumNo" INTEGER NOT NULL,

    CONSTRAINT "PriceVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Measurement" (
    "boletimId" INTEGER NOT NULL,
    "contractCode" TEXT NOT NULL,
    "itemCode" TEXT NOT NULL,
    "executionDate" DATE NOT NULL,
    "approvalDate" DATE NOT NULL,
    "qty" DECIMAL(14,2) NOT NULL,
    "slaPct" DECIMAL(5,2) NOT NULL,

    CONSTRAINT "Measurement_pkey" PRIMARY KEY ("boletimId")
);

-- CreateTable
CREATE TABLE "InvoiceEntry" (
    "lineId" INTEGER NOT NULL,
    "docNo" TEXT NOT NULL,
    "contractCode" TEXT NOT NULL,
    "boletimRef" INTEGER,
    "linkedBoletimId" INTEGER,
    "linkMatch" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "qty" DECIMAL(14,2) NOT NULL,
    "unitCents" DECIMAL(18,0) NOT NULL,
    "totalCents" DECIMAL(18,0) NOT NULL,
    "signedCents" DECIMAL(18,0) NOT NULL,

    CONSTRAINT "InvoiceEntry_pkey" PRIMARY KEY ("lineId")
);

-- CreateTable
CREATE TABLE "LegalDocument" (
    "id" INTEGER NOT NULL,
    "contractCode" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "uploadedAt" DATE NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "clauses" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "LegalDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditException" (
    "id" TEXT NOT NULL,
    "contractCode" TEXT NOT NULL,
    "regional" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "ruleCode" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "status" "ExceptionStatus" NOT NULL DEFAULT 'OPEN',
    "boletimId" INTEGER,
    "lineIds" INTEGER[],
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "impactCents" DECIMAL(18,0) NOT NULL,
    "calcMemory" JSONB NOT NULL,
    "clauseTopic" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuditException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Decision" (
    "id" TEXT NOT NULL,
    "exceptionId" TEXT NOT NULL,
    "outcome" "DecisionOutcome" NOT NULL,
    "reasonCode" "RejectionReason",
    "comment" TEXT,
    "contestedRule" TEXT,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiDraft" (
    "id" TEXT NOT NULL,
    "exceptionId" TEXT NOT NULL,
    "status" "DraftStatus" NOT NULL DEFAULT 'GENERATING',
    "content" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "promptHash" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Contract_regional_idx" ON "Contract"("regional");

-- CreateIndex
CREATE INDEX "ContractEvent_contractCode_effectiveFrom_idx" ON "ContractEvent"("contractCode", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "ContractEvent_contractCode_type_effectiveFrom_title_key" ON "ContractEvent"("contractCode", "type", "effectiveFrom", "title");

-- CreateIndex
CREATE UNIQUE INDEX "PriceVersion_contractCode_itemCode_validFrom_key" ON "PriceVersion"("contractCode", "itemCode", "validFrom");

-- CreateIndex
CREATE INDEX "Measurement_contractCode_idx" ON "Measurement"("contractCode");

-- CreateIndex
CREATE INDEX "InvoiceEntry_contractCode_idx" ON "InvoiceEntry"("contractCode");

-- CreateIndex
CREATE INDEX "InvoiceEntry_docNo_idx" ON "InvoiceEntry"("docNo");

-- CreateIndex
CREATE INDEX "LegalDocument_contractCode_idx" ON "LegalDocument"("contractCode");

-- CreateIndex
CREATE UNIQUE INDEX "AuditException_dedupeKey_key" ON "AuditException"("dedupeKey");

-- CreateIndex
CREATE INDEX "AuditException_regional_status_idx" ON "AuditException"("regional", "status");

-- CreateIndex
CREATE INDEX "AuditException_contractCode_idx" ON "AuditException"("contractCode");

-- CreateIndex
CREATE UNIQUE INDEX "Decision_exceptionId_key" ON "Decision"("exceptionId");

-- CreateIndex
CREATE INDEX "AiDraft_exceptionId_idx" ON "AiDraft"("exceptionId");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- AddForeignKey
ALTER TABLE "ContractEvent" ADD CONSTRAINT "ContractEvent_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriceVersion" ADD CONSTRAINT "PriceVersion_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceEntry" ADD CONSTRAINT "InvoiceEntry_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LegalDocument" ADD CONSTRAINT "LegalDocument_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditException" ADD CONSTRAINT "AuditException_contractCode_fkey" FOREIGN KEY ("contractCode") REFERENCES "Contract"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_exceptionId_fkey" FOREIGN KEY ("exceptionId") REFERENCES "AuditException"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiDraft" ADD CONSTRAINT "AiDraft_exceptionId_fkey" FOREIGN KEY ("exceptionId") REFERENCES "AuditException"("id") ON DELETE CASCADE ON UPDATE CASCADE;

