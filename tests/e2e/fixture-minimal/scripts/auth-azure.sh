#!/usr/bin/env bash
set -euo pipefail

# Authenticate with Azure DevOps artifact feed
echo "Authenticating with Azure DevOps..."
npx vsts-npm-auth -config .npmrc
echo "Authentication complete."