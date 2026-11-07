-- Screenshots taken before checkedAt existed: their newest version is when they were last checked.
UPDATE "CaptureRecipe" r SET "checkedAt" = v.latest
FROM (SELECT "recipeId", max("createdAt") AS latest FROM "CaptureVersion" GROUP BY "recipeId") v
WHERE v."recipeId" = r.id AND r."checkedAt" IS NULL;
