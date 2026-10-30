declare module "virtual:cf-course" {
  import type { PreparedThemes } from "@courseforge/design";
  import type { Course } from "@courseforge/schema";
  const prepared: { course: Course; themes: PreparedThemes };
  export default prepared;
}
