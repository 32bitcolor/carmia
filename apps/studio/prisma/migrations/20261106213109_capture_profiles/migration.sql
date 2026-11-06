-- CreateTable
CREATE TABLE "CaptureProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startUrl" TEXT NOT NULL,
    "allowedHosts" TEXT[],
    "loginMode" TEXT NOT NULL DEFAULT 'auto',
    "loginSteps" JSONB,
    "credentials" BYTEA,
    "session" BYTEA,
    "sessionAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaptureProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaptureRecipe" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "steps" JSONB NOT NULL DEFAULT '[]',
    "width" INTEGER NOT NULL DEFAULT 1440,
    "height" INTEGER NOT NULL DEFAULT 900,
    "scale" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "crop" TEXT,
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "redactions" JSONB NOT NULL DEFAULT '[]',
    "ignore" JSONB NOT NULL DEFAULT '[]',
    "alt" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaptureRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaptureVersion" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "assetKey" TEXT NOT NULL,
    "diff" DOUBLE PRECISION,
    "runId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CaptureVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CaptureVersion_assetKey_key" ON "CaptureVersion"("assetKey");

-- CreateIndex
CREATE UNIQUE INDEX "CaptureVersion_recipeId_version_key" ON "CaptureVersion"("recipeId", "version");

-- AddForeignKey
ALTER TABLE "CaptureProfile" ADD CONSTRAINT "CaptureProfile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureRecipe" ADD CONSTRAINT "CaptureRecipe_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "CaptureProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureRecipe" ADD CONSTRAINT "CaptureRecipe_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaptureVersion" ADD CONSTRAINT "CaptureVersion_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "CaptureRecipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
