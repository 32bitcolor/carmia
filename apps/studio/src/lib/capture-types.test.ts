import { describe, expect, it } from "vitest";
import { pageName } from "./capture-types";

describe("screenshot names from page addresses", () => {
  it("names hash-routed and path pages", () => {
    expect(pageName("https://console.jumpcloud.com/#/settings")).toBe("Settings");
    expect(pageName("https://console.jumpcloud.com/#/devices/list")).toBe("Devices list");
    expect(pageName("https://console.jumpcloud.com/#/getStarted")).toBe("Get started");
    expect(pageName("https://console.jumpcloud.com/#/saas-management/applications#newly_discovered")).toBe("Applications");
    expect(pageName("https://example.com/admin/user-groups/")).toBe("User groups");
    expect(pageName("https://example.com/#/users/5f1a2b3c4d5e6f7a8b9c0d1e")).toBe("Users (example)");
    expect(pageName("https://example.com/")).toBe("Home");
    expect(pageName("https://console.jumpcloud.com/#/users/add")).toBe("Add user");
    expect(pageName("https://console.jumpcloud.com/#/commands/new")).toBe("New command");
    expect(pageName("https://console.jumpcloud.com/#/devices/new/macos")).toBe("New device (macOS)");
    expect(pageName("https://console.jumpcloud.com/#/ldap")).toBe("LDAP");
    expect(pageName("https://console.jumpcloud.com/#/policies")).toBe("Policies");
  });
});
