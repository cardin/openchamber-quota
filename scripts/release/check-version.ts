import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

const manifestVersion = (ref: string, file: string): string => {
  const { version } = JSON.parse(git("show", `${ref}:${file}`));
  if (typeof version !== "string" || !semver.test(version)) {
    throw new Error(`${file} at ${ref} must declare a version like 1.2.3.`);
  }
  return version;
};

const newerThan = (version: string, baseline: string): boolean => {
  const candidate = version.split(".");
  const previous = baseline.split(".");
  for (const [index, part] of candidate.entries()) {
    if (part !== previous[index]) return BigInt(part) > BigInt(previous[index]);
  }
  return false;
};

const version = manifestVersion("HEAD", "package.json");
const pluginVersion = manifestVersion("HEAD", "src/opencode-plugin/package.json");
if (pluginVersion !== version) {
  throw new Error(`Extension (${version}) and OpenCode plugin (${pluginVersion}) versions must match.`);
}

const tag = `v${version}`;
const tags = git("tag", "--list", "v[0-9]*", "--sort=-v:refname")
  .split("\n")
  .filter((name) => name.startsWith("v") && semver.test(name.slice(1)));
const base = process.env.RELEASE_BASE;
const tagExists = tags.includes(tag);
if (tagExists && (base || git("rev-parse", `${tag}^{commit}`) !== git("rev-parse", "HEAD"))) {
  throw new Error(`${tag} already belongs to a release. Bump both manifests before merging.`);
}
const latestTag = tags[0];
if (!tagExists && latestTag && !newerThan(version, latestTag.slice(1))) {
  throw new Error(`${tag} must be newer than ${latestTag}. Bump both manifests before merging.`);
}
if (base) {
  const baseVersion = manifestVersion(base, "package.json");
  if (!newerThan(version, baseVersion)) {
    throw new Error(`${tag} must be newer than the base branch's v${baseVersion}.`);
  }
}

const previousTag = tags.find((name) => newerThan(version, name.slice(1))) ?? "";
console.log(`Release version: ${tag}`);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\nprevious_tag=${previousTag}\ntag_exists=${tagExists}\n`);
}
