# Demo Service Service — Developer Setup

## Prerequisites

- Node.js 20.x
- pnpm 9.x (`npm i -g pnpm`)
- AWS CLI v2
- SAM CLI (`brew install aws-sam-cli`)

## First-time Setup

```bash
pnpm run setup
```

## Available Scripts

| Script | Description |
|--------|-------------|
| `pnpm build` | Lint, test, and compile |
| `pnpm test` | Run all tests |
| `pnpm test:unit` | Unit tests only |
| `pnpm test:integration` | Integration tests |
| `pnpm lint` | Lint source files |
| `pnpm start:local` | Run locally with SAM |
| `pnpm docs:serve` | Serve API docs |

## Environment Variables

Copy `.env.example` to `.env` and fill in the required values.

## Authentication

Run `scripts/auth-azure.sh` to authenticate with the Azure DevOps npm feed.