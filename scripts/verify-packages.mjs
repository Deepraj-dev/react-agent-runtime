import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import console from "node:console";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { URL, fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const packageFolders = ["packages", "packages/adapters"].flatMap((group) =>
  readdirSync(join(root, group), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "adapters")
    .map(({ name }) => join(root, group, name)),
);
const packages = new Map(
  packageFolders.map((directory) => {
    const manifest = JSON.parse(
      readFileSync(join(directory, "package.json"), "utf8"),
    );
    return [manifest.name, { manifest, directory }];
  }),
);

function exportPaths(target) {
  if (typeof target === "string") return [target.slice(2)];
  if (target === null) return [];
  return Object.values(target).flatMap(exportPaths);
}

const releaseVersion = process.argv[2];
const scratch = mkdtempSync(join(tmpdir(), "react-agent-runtime-pack-"));
try {
  for (const { manifest, directory } of packages.values()) {
    assert.match(
      manifest.name,
      /^(?:react-agent-runtime|@react-agent-runtime\/[\w-]+)$/,
    );
    assert.equal(manifest.type, "module", manifest.name);
    assert.notEqual(manifest.private, true, manifest.name);
    assert.equal(manifest.publishConfig?.access, "public", manifest.name);
    assert.notEqual(manifest.version, "0.0.0", manifest.name);
    if (releaseVersion)
      assert.equal(manifest.version, releaseVersion, manifest.name);

    const archive = join(scratch, `${manifest.name.split("/").at(-1)}.tgz`);
    execFileSync("pnpm", ["pack", "--out", archive, "--silent"], {
      cwd: directory,
    });
    const files = new Set(
      execFileSync("tar", ["-tzf", archive], { encoding: "utf8" })
        .trim()
        .split("\n"),
    );
    for (const file of files) {
      assert.match(
        file,
        /^package\/(?:dist\/|src\/|package\.json$|LICENSE$|README\.md$|CHANGELOG\.md$)/,
        manifest.name,
      );
    }
    assert.ok(
      files.has("package/LICENSE"),
      `${manifest.name} is missing its license`,
    );

    const packed = JSON.parse(
      execFileSync("tar", ["-xOzf", archive, "package/package.json"], {
        encoding: "utf8",
      }),
    );
    assert.equal(packed.name, manifest.name);
    assert.equal(packed.version, manifest.version);
    assert.deepEqual(packed.exports, manifest.exports);
    assert.deepEqual(
      packed.peerDependenciesMeta,
      manifest.peerDependenciesMeta,
    );
    for (const file of exportPaths(packed.exports)) {
      assert.ok(
        files.has(`package/${file}`),
        `${packed.name} is missing ${file}`,
      );
    }

    for (const section of [
      "dependencies",
      "optionalDependencies",
      "peerDependencies",
      "devDependencies",
    ]) {
      for (const [name, version] of Object.entries(packed[section] ?? {})) {
        assert.doesNotMatch(
          version,
          /^(workspace|file|link):/,
          `${packed.name} → ${name}`,
        );
        const sourceRange = manifest[section]?.[name];
        if (sourceRange === "workspace:^") {
          assert.ok(packages.has(name), `Unknown workspace dependency ${name}`);
          assert.equal(
            version,
            `^${packages.get(name).manifest.version}`,
            `${packed.name} → ${name}`,
          );
        }
      }
    }
    console.log(`Verified ${packed.name}@${packed.version}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
