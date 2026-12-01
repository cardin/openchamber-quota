import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { bumpVersion, parseBump, type Bump } from "./version.ts";

const SEMVER = /^v(\d+)\.(\d+)\.(\d+)$/;

const arg = (name: string, fallback: string): string => {
  const prefix = `--${name}=`;
  const value = process.argv.find((item) => item.startsWith(prefix));
  return value ? value.slice(prefix.length) : fallback;
};

const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

const packageVersion = (
  JSON.parse(readFileSync("package.json", "utf8")) as { version: string }
).version;
if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) {
  throw new Error(`package.json has an invalid version: ${packageVersion}`);
}

const bumpInput = arg("bump", "auto");
if (!["auto", "major", "minor", "patch"].includes(bumpInput)) {
  throw new Error(`Unknown bump: ${bumpInput}`);
}
const forced = bumpInput !== "auto";

const tags = git("tag", "--list", "v[0-9]*", "--sort=-v:refname")
  .split("\n")
  .filter((tag) => SEMVER.test(tag));
const latestTag = tags[0];
const previous = latestTag ? latestTag.slice(1) : packageVersion;
const head = git("rev-parse", "HEAD");

const headTags = git("tag", "--points-at", "HEAD").split("\n").filter(Boolean);
let latestParents: string[] = [];
if (latestTag) {
  const latestCommit = git("rev-list", "-n1", latestTag);
  latestParents = git("rev-list", "--parents", "-n1", latestCommit).split(" ");
}
const alreadyReleased =
  !forced &&
  !!latestTag &&
  (headTags.includes(latestTag) || latestParents[1] === head);

const output = (values: Record<string, string>): void => {
  console.log(JSON.stringify(values, null, 2));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(""),
    );
  }
};

if (alreadyReleased && latestTag) {
  output({
    skip: "true",
    version: latestTag.slice(1),
    tag: latestTag,
    previous,
    previous_tag: tags[1] ?? "",
    bump: "none",
    commits: "0",
  });
  process.exit(0);
}

const hasParent = git("rev-list", "--parents", "-n1", "HEAD").split(" ").length > 1;
const range = latestTag ? `${latestTag}..HEAD` : hasParent ? "HEAD^..HEAD" : "HEAD";
const messages = execFileSync("git", ["log", "--format=%B%x00", range], {
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
})
  .split("\0")
  .map((message) => message.trim())
  .filter(Boolean);

const desired = forced ? (bumpInput as Bump) : parseBump(messages);
const result = bumpVersion(previous, desired, { preMajor: !forced });

output({
  skip: "false",
  version: result.version,
  tag: `v${result.version}`,
  previous,
  previous_tag: latestTag ?? "",
  bump: result.bump,
  commits: String(messages.length),
});
