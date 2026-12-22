-- The image editor: marks drawn on an image, kept as data over the untouched original.
ALTER TABLE "Asset" ADD COLUMN "markup" JSONB, ADD COLUMN "markupBase" TEXT;
