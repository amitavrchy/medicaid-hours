-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "planCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "planEnding" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "planStatus" TEXT,
ADD COLUMN     "planUntil" TIMESTAMP(3),
ADD COLUMN     "stripeCustomer" TEXT,
ADD COLUMN     "stripeItem" TEXT,
ADD COLUMN     "stripeSubscription" TEXT,
ADD COLUMN     "trialEndsAt" TIMESTAMP(3) NOT NULL DEFAULT (now() + '30 days'::interval);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "orgId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "providerRef" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerRef_key" ON "Payment"("providerRef");

-- CreateIndex
CREATE INDEX "Payment_orgId_status_idx" ON "Payment"("orgId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_stripeCustomer_key" ON "Organization"("stripeCustomer");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

