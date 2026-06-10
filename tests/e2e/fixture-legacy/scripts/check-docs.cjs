#!/usr/bin/env node
'use strict';
const { existsSync } = require("fs");

const required = ["docs/openapi.yaml", "DEV_SETUP.md", "README.md"];
const missing = required.filter((f) => !existsSync(f));
if (missing.length > 0) {
  console.error("Missing documentation files:", missing.join(", "));
  process.exit(1);
}
console.log("Documentation check passed.");