import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const source = await readFile(resolve("src/__tests__/settingsAppearance.test.tsx"), "utf8");
const context = await readFile(resolve("src/context/WorkspaceAppearanceContext.tsx"), "utf8");
const bootstrap = await readFile(resolve("index.html"), "utf8");
const stylesheet = await readFile(resolve("src/index.css"), "utf8");
assert.match(context, /localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(safe\)\)/);
assert.match(context, /localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(next\)\)/);
assert.match(bootstrap, /kairos\.workspace-appearance\.v1/);
assert.match(stylesheet, /image-free ambient orb wallpaper/);
assert.match(stylesheet, /50% 43%/);
assert.doesNotMatch(stylesheet, /images\.unsplash\.com/i);

const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
}).outputText;
const directory = await mkdtemp(join(tmpdir(), "kairos-settings-tests-"));
const output = join(directory, "settingsAppearance.test.mjs");
try {
  await writeFile(output, compiled, "utf8");
  const testModule = await import(pathToFileURL(output).href);
  const engine = await import(pathToFileURL(resolve("src/context/workspaceAppearanceEngine.js")).href);
  const passed = testModule.runSettingsAppearanceTests(engine.applyWorkspaceAppearance);
  assert.equal(passed, 7);
  console.log("Workspace appearance tests passed: " + passed + " live-preview cases and local persistence checks.");
} finally {
  await rm(directory, { recursive: true, force: true });
}
