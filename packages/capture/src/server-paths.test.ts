import { describe, expect, it } from "vitest";
import "./server";
import { clickVerdict } from "./click-safety";
import { parseHtml } from "./dom";
import { pathTo, type WalkScreen } from "./path";
import { findElement, printOf } from "./reanchor";

const judge = (html: string, sel = "[x]") => clickVerdict(parseHtml(`<!doctype html><body>${html}</body>`).querySelector(sel)!);

describe("which clicks the server may repeat", () => {
  const safe = [
    '<a x href="/users/42">Ada Lovelace</a>',
    '<a x href="#/users">Users</a>',
    "<button x>Add user</button>",
    "<button x>+ New policy</button>",
    '<button><svg x></svg>More actions</button>',
    '<button x aria-label="Actions" aria-haspopup="menu"><svg></svg></button>',
    '<button x aria-expanded="false">Ada</button>',
    '<div role="tab" x>Security</div>',
    "<details><summary x>Advanced</summary></details>",
    '<button x title="Open navigation"></button>',
    "<table><tr><td x>Ada Lovelace, ada@example.com, Active, last seen today</td></tr></table>",
    '<div role="dialog"><button x aria-label="Close"></button></div>',
    '<div role="dialog"><div role="tab" x>Details</div></div>',
    '<form><button x type="button" aria-haspopup="listbox">Role</button></form>',
    '<input x type="search" placeholder="Search users">',
    '<a x href="#" aria-haspopup="true">Account</a>',
  ];
  const unsafe = [
    "<button x>Save</button>",
    "<button x>Save changes</button>",
    "<button x>Delete user</button>",
    '<button x aria-label="Delete"><svg></svg></button>',
    '<button x aria-haspopup="dialog">Delete…</button>',
    "<button x>Yes, remove it</button>",
    '<div role="menuitem" x>Suspend</div>',
    '<div role="menuitem" x>Reset password</div>',
    '<div role="menuitem" x>Make owner</div>',
    '<a x href="/logout">Ada</a>',
    '<a x href="/users/4/delete">Ada</a>',
    '<a x href="/x?action=revoke">Details</a>',
    '<a x href="#">Send invite</a>',
    '<a x href="#">Go</a>',
    '<a x href="/report.csv" download>Report</a>',
    '<a x href="mailto:a@b.co">Email</a>',
    "<form><input name=a><button x>Create</button></form>",
    "<form><input name=a><button x>Next</button></form>",
    '<div role="dialog"><button x>Add</button></div>',
    '<div role="dialog"><button x>Create user</button></div>',
    '<input x type="checkbox">',
    '<label x><input type="checkbox"> Require MFA</label>',
    '<div role="switch" x>MFA</div>',
    "<select x><option>Admin</option></select>",
    '<input x type="text" name="email">',
    "<button x></button>",
    "<button x>Speichern</button>",
    "<button x>Löschen</button>",
    "<button x>Boop</button>",
    "<div x>Go live</div>",
    "<button x>Run command</button>",
    "<button x>Sign out</button>",
  ];
  for (const h of safe) it(`repeats ${h}`, () => expect(judge(h)).toEqual({ safe: true }));
  for (const h of unsafe) it(`leaves alone ${h}`, () => expect(judge(h).safe).toBe(false));
  it("says why, naming the button", () => {
    const v = judge("<button x>Delete user</button>");
    expect(!v.safe && v.why).toBe("“Delete user” looks like it changes something");
  });
});

describe("the way to a screen", () => {
  const s = (id: string, url: string, click: string | null, min: number, by = "ada"): WalkScreen => ({ id, url, click: click ? { cf: click } : null, at: min * 60_000, by });
  const U = "https://app.example.com/users";
  it("is its address, when that changed", () => {
    expect(pathTo("b", [s("a", "https://app.example.com/", "5", 0), s("b", U, "9", 1)])).toEqual({ url: U, clicks: [] });
  });
  it("adds each click made since the address changed", () => {
    const all = [s("a", "https://app.example.com/", "5", 0), s("list", U, "9", 1), s("menu", U, "12", 2), s("dialog", `${U}/`, null, 3)];
    expect(pathTo("dialog", all)).toEqual({ url: `${U}/`, clicks: [{ screen: "list", cf: "9" }, { screen: "menu", cf: "12" }] });
    // Reordering the collection doesn't change how it was captured.
    expect(pathTo("dialog", [...all].reverse())!.clicks).toHaveLength(2);
  });
  it("doesn't join different walks", () => {
    expect(pathTo("b", [s("a", U, "9", 0), s("b", U, null, 90)])!.clicks).toEqual([]);
    expect(pathTo("b", [s("a", U, "9", 0, "bo"), s("b", U, null, 1)])!.clicks).toEqual([]);
    expect(pathTo("b", [s("a", U, null, 0), s("b", U, null, 1)])!.clicks).toEqual([]);
    expect(pathTo("nope", [])).toBeNull();
  });
});

describe("finding what was clicked, on the app as it is now", () => {
  const old = parseHtml('<!doctype html><body data-cf="1"><table data-cf="2"><tr data-cf="3"><td data-cf="4">Ada</td><td data-cf="5"><button data-cf="6" class="menu">Actions</button></td></tr><tr data-cf="7"><td data-cf="8">Grace</td><td data-cf="9"><button data-cf="10" class="menu">Actions</button></td></tr></table></body>');
  const find = (html: string, cf: string) => {
    const doc = parseHtml(`<!doctype html><body>${html}</body>`);
    return findElement(printOf(old, cf)!, doc, Array.from(doc.querySelectorAll("*")));
  };
  const now = '<nav><button>Actions</button></nav><table><tr><td>Alan</td><td><button class="menu">Actions</button></td></tr><tr><td>Grace</td><td><button id="g" class="menu">Actions</button></td></tr><tr><td>Ada</td><td><button id="a" class="menu">Actions</button></td></tr></table>';
  it("tells rows apart by what's in them, wherever they moved", () => {
    expect(find(now, "10")!.id).toBe("g");
    expect(find(now, "6")!.id).toBe("a");
  });
  it("finds nothing rather than something else", () => {
    expect(find("<p>Maintenance</p><button>Log in</button>", "6")).toBeNull();
    expect(printOf(old, "99")).toBeNull();
  });
});
