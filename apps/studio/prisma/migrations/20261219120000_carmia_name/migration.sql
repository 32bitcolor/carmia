-- The product is now called Carmia. New installs default to that name, and an organisation
-- still carrying the old default is renamed. Custom names are left alone.
ALTER TABLE "OrgSettings" ALTER COLUMN "name" SET DEFAULT 'Carmia';
UPDATE "OrgSettings" SET "name" = 'Carmia' WHERE "name" = 'CourseForge';
