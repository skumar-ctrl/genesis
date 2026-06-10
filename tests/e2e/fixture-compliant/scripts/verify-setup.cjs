#!/usr/bin/env node
'use strict';
const { execSync } = require("child_process");

try {
  execSync("node --version", { stdio: "pipe" });
  execSync("pnpm --version", { stdio: "pipe" });
  console.log("Setup verified: node and pnpm are available.");
} catch (e) {
  console.error("Setup verification failed:", e.message);
  process.exit(1);
}