import { describe, expect, test } from "bun:test";
import { bumpVersion, parseBump } from "../../scripts/release/version.ts";

describe("release versioning", () => {
  test("conventional commits choose the highest bump", () => {
    expect(parseBump([])).toBe("patch");
    expect(parseBump(["fix: correct reset time"])).toBe("patch");
    expect(parseBump(["docs: clarify setup"])).toBe("patch");
    expect(parseBump(["Merge pull request #12 from cardin/feature"])).toBe("patch");
    expect(parseBump(["feat: add provider"])).toBe("minor");
    expect(parseBump(["feat(ui): add provider"])).toBe("minor");
    expect(parseBump(["fix: one", "feat: two"])).toBe("minor");
    expect(parseBump(["feat!: replace provider API"])).toBe("major");
    expect(parseBump(["chore: cleanup\n\nBREAKING CHANGE: remove old route"])).toBe("major");
  });

  test("pre-1.0 breaking changes bump minor", () => {
    expect(bumpVersion("0.2.4", "patch")).toEqual({ version: "0.2.5", bump: "patch" });
    expect(bumpVersion("0.2.4", "minor")).toEqual({ version: "0.3.0", bump: "minor" });
    expect(bumpVersion("0.2.4", "major")).toEqual({ version: "0.3.0", bump: "minor" });
  });

  test("1.0 and a forced major use the requested bump", () => {
    expect(bumpVersion("1.2.3", "major")).toEqual({ version: "2.0.0", bump: "major" });
    expect(bumpVersion("1.2.3", "minor")).toEqual({ version: "1.3.0", bump: "minor" });
    expect(bumpVersion("1.2.3", "patch")).toEqual({ version: "1.2.4", bump: "patch" });
    expect(bumpVersion("0.2.4", "major", { preMajor: false })).toEqual({
      version: "1.0.0",
      bump: "major",
    });
  });
});
