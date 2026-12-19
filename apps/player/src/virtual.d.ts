declare module "virtual:cf-course" {
  import type { PreparedThemes } from "@carmia/design";
  import type { Course } from "@carmia/schema";
  const prepared: { course: Course; themes: PreparedThemes };
  export default prepared;
}
