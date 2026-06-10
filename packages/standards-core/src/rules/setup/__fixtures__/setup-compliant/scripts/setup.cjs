#!/usr/bin/env node
'use strict';
const { execSync } = require('child_process');
execSync('pnpm install', { stdio: 'inherit' });
console.log('Setup complete.');
