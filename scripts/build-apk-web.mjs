import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const stashDir = path.join(root, ".apk-build-stash");

// Server-only routes and proxy cannot exist during Next.js static export (`output: "export"`).
// We copy them into `.apk-build-stash/`, remove from `src/`, and always restore in `finally`.
const STASH_ENTRIES = [
  { src: path.join(root, "src", "app", "api"), dest: path.join(stashDir, "api") },
  { src: path.join(root, "src", "app", "auth"), dest: path.join(stashDir, "auth") },
  { src: path.join(root, "src", "proxy.ts"), dest: path.join(stashDir, "proxy.ts") },
];

function stashEntry(srcPath, destPath) {
  if (!fs.existsSync(srcPath)) return;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.cpSync(srcPath, destPath, { recursive: true, force: true });
  fs.rmSync(srcPath, { recursive: true, force: true });
}

function restoreAll() {
  for (const entry of STASH_ENTRIES) {
    if (fs.existsSync(entry.dest)) {
      fs.mkdirSync(path.dirname(entry.src), { recursive: true });
      fs.cpSync(entry.dest, entry.src, { recursive: true, force: true });
    }
  }
  if (fs.existsSync(stashDir)) {
    fs.rmSync(stashDir, { recursive: true, force: true });
  }
}

// Recover from any previously interrupted run
restoreAll();

let exitCode = 1;
try {
  for (const entry of STASH_ENTRIES) {
    stashEntry(entry.src, entry.dest);
  }

  // Clear stale .next cache so Next.js does not reference stashed routes
  const nextDir = path.join(root, ".next");
  if (fs.existsSync(nextDir)) {
    fs.rmSync(nextDir, { recursive: true, force: true });
  }

  const nextCli = path.join(root, "node_modules", "next", "dist", "bin", "next");

  const result = spawnSync(process.execPath, [nextCli, "build"], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      BUILD_TARGET: "apk",
      NEXT_PUBLIC_CAPACITOR: "1",
    },
  });

  exitCode = result.status ?? 1;
} finally {
  restoreAll();
}

process.exit(exitCode);
