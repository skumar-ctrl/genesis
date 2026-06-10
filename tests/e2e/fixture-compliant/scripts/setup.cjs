#!/usr/bin/env node
'use strict';
const { execSync } = require("child_process");

console.log("Setting up project...");
execSync("pnpm install", { stdio: "inherit" });
console.log("\nSetup complete. Run \"pnpm build\" to compile.");