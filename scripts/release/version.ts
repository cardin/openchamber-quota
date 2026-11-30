export type Bump = "major" | "minor" | "patch";

export type VersionBump = {
  version: string;
  bump: Bump;
};

const CONVENTIONAL = /^([a-zA-Z]+)(?:\([^)]*\))?(!)?:/;
const BREAKING_BODY = /(^|\n)BREAKING[ -]CHANGE:/i;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Every merge releases. Conventional `feat` commits bump minor, breaking
 * changes bump major, and anything else bumps patch.
 */
export const parseBump = (messages: readonly string[]): Bump => {
  let bump: Bump = "patch";
  for (const message of messages) {
    const header = message.split("\n", 1)[0] ?? "";
    const match = CONVENTIONAL.exec(header);
    if (!match) continue;
    if (match[2] === "!" || BREAKING_BODY.test(message)) return "major";
    if (match[1].toLowerCase() === "feat" && bump === "patch") bump = "minor";
  }
  return bump;
};

export const bumpVersion = (
  current: string,
  bump: Bump,
  options: { preMajor?: boolean } = {},
): VersionBump => {
  const match = SEMVER.exec(current);
  if (!match) throw new Error(`Invalid version: ${current}`);
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const effective =
    options.preMajor !== false && major === 0 && bump === "major" ? "minor" : bump;
  const version =
    effective === "major"
      ? `${major + 1}.0.0`
      : effective === "minor"
        ? `${major}.${minor + 1}.0`
        : `${major}.${minor}.${patch + 1}`;
  return { version, bump: effective };
};
