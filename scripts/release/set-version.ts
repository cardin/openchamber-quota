import { readFileSync, writeFileSync } from "node:fs";

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error(`Expected a version like 1.2.3, got: ${version ?? "nothing"}`);
}

for (const file of ["package.json", "src/opencode-plugin/package.json"]) {
  const packageJson = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  packageJson.version = version;
  writeFileSync(file, `${JSON.stringify(packageJson, null, 2)}\n`);
  console.log(`Set ${file} version to ${version}.`);
}
