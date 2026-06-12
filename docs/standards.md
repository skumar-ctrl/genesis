# ITS Development Standards - Warp AI Rules

**Version:** 3.4.3  
**Source:** WARP.md v3.1.4 + ChassisExample alignment + REST_API_STANDARDS.md  
**Last Updated:** April 20, 2026  
**Purpose:** Condensed standards for Warp AI global rules system, targeted at ITS repositories remaining in Azure DevOps.

> **Note:** This document is a mirror of the canonical ruleset maintained at
> [`ITS.Standards/warp-rules/its-global-development-standards.md`](https://dev.azure.com/ITS-Enterprise/ITSDev/_git/ITS.Standards?path=%2Fwarp-rules%2Fits-global-development-standards.md).
> Genesis encodes these standards as executable rules. When the canonical
> source changes, update this mirror to match.

> **Audience note:** This ruleset serves ITS repositories remaining in Azure DevOps. Services hosted in GitHub should load the equivalent ruleset from `engineering-standards` instead.

---

## Applicability

**These standards apply to:**
- TypeScript + AWS Lambda + API Gateway services hosted in Azure DevOps
- Backend microservices and APIs that consume `@its/chassislibs`

**NOT applicable to:**
- Services hosted in GitHub (use `engineering-standards`)
- Pure domain libraries (no infrastructure)
- Development tools and utilities
- Non-TypeScript projects

---

## Core Framework — ChassisLibs

### 0. ChassisLibs Is the Mandatory Foundation
**All microservices in scope of this ruleset (ADO-hosted ITS services) MUST use `@its/chassislibs` as their routing, middleware, and observability foundation.**

Do NOT build custom middleware, custom loggers, or custom HTTP clients. Use ChassisLibs.

**Required patterns:**

| Concern | ChassisLibs API |
|---------|----------------|
| Entry point | `composeRoutes()` + `buildRouter()` |
| Middleware stack | `commonMiddleware` (JSON parsing, schema validation, error handling, X-Ray, logging) |
| Route definitions | `ExtendedRoute` with declarative `requestSchema` / `responseSchema` |
| Structured logging | `tracer.getLogger()` — auto-injects X-Ray trace IDs |
| X-Ray tracing | `tracer.getCurrentSegment()` for subsegments |
| Outbound HTTP | `RESTClient`, `SOAPClient`, `XMLClient` with circuit breakers |
| Config secrets | `SSMService` for Parameter Store access |

**Entry point pattern (src/index.ts):**
```typescript
import { composeRoutes, buildRouter } from '@its/chassislibs';
import { myRoutes } from './routes/myRoutes.js';

const routes = composeRoutes([myRoutes]);
export const handler: any = buildRouter(routes);
```

**Route definition pattern:**
```typescript
import type { ExtendedRoute } from '@its/chassislibs';
import requestSchema from '../schemas/myRequest.schema.json' with { type: 'json' };
import responseSchema from '../schemas/myResponse.schema.json' with { type: 'json' };

export const myRoutes: ExtendedRoute[] = [
  {
    path: '/items',
    method: 'POST',
    handler: createItem,
    requestSchema,   // Validated automatically by commonMiddleware
    responseSchema,  // Response validation in non-prod environments
  },
];
```

**Dependency:** `"@its/chassislibs": "file:../ITS.ChassisLibs"` (local) or published package version.
You MUST also add all transitive dependencies explicitly (middy, aws-xray-sdk, etc.) because `file:` creates a symlink, not a full install.

**ChassisLibs Repo:** https://dev.azure.com/ITS-Enterprise/ITSDev/_git/ITS.ChassisLibs

---

## Architecture & Design

### 1. Library-First Architecture
**"Library First, Then Plumbing"**

- Build pure TypeScript business logic BEFORE AWS plumbing
- Development order: Core Logic → Library Layer → Plumbing Layer → Infrastructure
- Pure classes with no AWS SDK dependencies
- Thin API wrappers (5-10 lines)

### 2. Typed Errors Pattern
**Libraries use custom typed errors. Handlers use `http-errors`.**

| Layer | Error Type |
|-------|------------|
| Repositories | Custom typed errors (e.g., `ConditionalCheckFailedError`) |
| Services | Custom typed errors (e.g., `BusinessRuleViolationError`) |
| Handlers | `http-errors` library (e.g., `createError.Conflict()`, `createError.NotFound()`) |

- Libraries return `null` for missing data, throw custom errors for failures
- Handlers **throw** `http-errors` — `commonMiddleware` formats them into consistent responses
- Do NOT catch errors and manually build responses; let the middleware handle it
- Always include type guards for custom errors
- Dependency: `"http-errors": "^2.0.0"` + `"@types/http-errors"` in devDependencies

### 3. Handler Separation Pattern
**MANDATORY: Handlers in separate files from router.**

- One handler per file, file name matches function name
- `router.ts`: imports only, route definitions, NO logic
- Handler files: business logic, error handling, tracing
- Example: `createUser.ts` exports `createUser` handler

### 4. Lambda as Domain Service
- One Lambda per bounded context (e.g., UserService handles all user operations)
- Shared dependencies in warm containers
- 1 cold start instead of multiple

### 5. API Gateway at Domain Level
- ALL Lambda invocations fronted by API Gateway
- NO direct Lambda-to-Lambda calls
- Use API keys for security

---

## Data & Identifiers

### 6. ULID for All Identifiers
- Use ULID (not UUID) for all entity IDs
- Time-sortable, better DynamoDB performance
- 26 characters, URL-safe

```typescript
import { ulid } from 'ulid';
const userId = ulid();
```

### 7. Always Include Timestamps
- ALL entities MUST include `createdAt` and `updatedAt`

### 8. DynamoDB Multi-Table Design
- One table per entity (NOT single-table design)
- Think document-oriented (like MongoDB)
- NO ORM frameworks - use Repository pattern

### 9. DynamoDB Conditional Writes
- ALWAYS use conditional expressions on writes
- Create: `attribute_not_exists(userId)`
- Update: `attribute_exists(userId)`

---

## Testing & Quality

### 10. Jest Test Harness
- Target: 80%+ test coverage
- Structure: `tests/unit/`, `tests/integration/`, `tests/e2e/`
- Focus on business logic, not AWS infrastructure

### 11. Integration Testing Standard
**MANDATORY for all API services.**

Required npm scripts:
- `test:integration`
- `test:integration:local`
- `test:integration:dev`

Coverage requirements:
- CRUD operations (POST, GET, PUT, DELETE, LIST)
- Validation errors (400)
- Authentication (401/403)
- Error handling (404, 409, 500)
- Health endpoints

### 12. Mock Adapters
- In-memory implementations for repositories and external APIs
- Must implement same interfaces as real adapters
- Include `reset()` and `seed()` methods

### 13. Mandatory Code Comments
**Code comments are MANDATORY.**

Comment:
- WHY (reasoning behind decisions)
- Trade-offs and alternatives considered
- Warnings (performance/security concerns)
- Complex logic explanations
- TSDoc/JSDoc for all public methods

Don't comment obvious code (WHAT).

---

## API Design

### 14. No API Response Envelopes
Return resources directly at root level.

```typescript
// ✅ GOOD
{ "id": "123", "name": "John" }

// ❌ BAD
{ "data": { "id": "123", "name": "John" } }
```

### 15. OpenAPI Specification Requirement
**MANDATORY for all API services.**

- Location: `docs/openapi.yaml`
- Required npm scripts: `docs:validate`, `docs:serve`, `docs:bundle`
- CI/CD validation required
- Update when: adding endpoints, changing schemas, auth requirements

### 16. Path & Query Parameter Validation
**ALWAYS use `pathParams` and `queryParams` in ExtendedRoute.**

Built-in format validators:
- `ulid` - ULID identifier (preferred for DynamoDB keys)
- `uuid` - UUID v4
- `email` - RFC 5322 email
- `url` - HTTP/HTTPS URL
- `date` - ISO date (YYYY-MM-DD)
- `datetime` - ISO date-time
- `iso8601` - ISO 8601 timestamp
- `phone` - E.164 phone number
- `alphanumeric` - Letters/numbers only
- `numeric` - Numbers only

```typescript
{
  method: 'GET',
  path: '/users/:userId',
  pathParams: { userId: { type: 'string', format: 'ulid', required: true } },
  queryParams: { limit: { type: 'number', default: 10, min: 1, max: 100 } },
  strictQueryParams: true
}
```

### 17. Schema Validation via Route Definition
**MANDATORY: Validate requests AND responses declaratively on route definitions.**

- Schemas stored as separate JSON files in `src/schemas/` (e.g., `myRequest.schema.json`)
- Passed as `requestSchema` and `responseSchema` on `ExtendedRoute` — commonMiddleware validates automatically
- Request schemas validate the **parsed body directly** (Middy's jsonBodyParser has already extracted it)
- Response schemas validate handler output in non-prod environments
- Additionally use class-validator for rich business logic validation where needed

### 18. Required Health & Warmup Endpoints
**All user-facing Lambda APIs MUST include BOTH endpoints:**

| Endpoint | Purpose |
|----------|--------|
| `GET /health` | Monitoring — AWS health checks and load balancers report service availability |
| `GET /warmup` | Cold-start prevention — CloudWatch Event pings every 5 minutes |

Both return `200` with a minimal JSON body. Neither should invoke business logic or database calls.

### 19. REST API Resource Design
**URL structure and resource conventions for all REST APIs.**

**URL Patterns:**
- Version prefix first: `/v1/resource`, NOT `/api/v1/resource`
- Singular nouns: `/v1/group`, `/v1/user`, NOT `/v1/groups`, `/v1/users`
- No domain prefixes: `/v1/group`, NOT `/v1/user-service/group`
- Nested resources for ownership: `/v1/group/{groupId}/member`

**Pagination (cursor-based ONLY):**
```typescript
// Request
GET /v1/items?limit=25&cursor=abc123

// Response
{
  "items": [...],
  "pagination": {
    "cursor": "nextCursorValue",  // null if no more
    "hasMore": true
  }
}
```
Never use offset-based pagination (performance degrades at scale).

**Sensitive Data Redaction:**
- Redact PII by default (mask email, phone, SSN, etc.)
- Use `?includeSensitive=true` query param for authorized full access
- Validate caller permissions before honoring `includeSensitive`

### 20. Idempotency for Mutations
**All POST/PUT/PATCH operations SHOULD support idempotency.**

- Accept `Idempotency-Key` header (client-generated ULID or UUID)
- Cache responses in DynamoDB with 24-hour TTL
- Return cached response for duplicate keys
- See `ENTERPRISE_PRODUCTION_STANDARDS.md` for full implementation pattern

---

## AWS & Observability

### 21. AWS SSM Configuration Management
**ALL configuration MUST be in AWS SSM Parameter Store.**

- NEVER hardcode secrets, API keys, URLs
- Store each parameter separately (NOT JSON blobs)
- ALWAYS store URLs and endpoints in SSM
- Naming: `/{Environment}/{ServiceName}/{parameter-name}`

### 22. AWS X-Ray Distributed Tracing
**MANDATORY in SAM template:** `Tracing: Active` under `Globals > Function`.

```yaml
Globals:
  Function:
    Tracing: Active  # Required — enables X-Ray
```

**In code — use ChassisLibs tracer:**
```typescript
import { tracer } from '@its/chassislibs';

const segment = tracer.getCurrentSegment();
const subsegment = segment?.addNewSubsegment('myOperation');
try {
  subsegment?.addAnnotation('userId', userId);  // Indexed, filterable
  subsegment?.addMetadata('request', details);   // Not indexed, for debugging
  // ... do work
} finally {
  subsegment?.close();  // CRITICAL: always close in finally
}
```

- **Annotations** — indexed, filterable in X-Ray console (use for IDs, status codes, boolean flags)
- **Metadata** — not indexed, for debugging (use for request/response payloads, error details)
- NEVER trace: full request/response bodies, PII, secrets
- Create subsegments for: DB queries, external API calls, business logic sections needing perf tracking

### 23. Structured Logging via ChassisLibs
**NEVER use `console.log()`, `console.info()`, `console.warn()`, or `console.error()`.**

Use the ChassisLibs logger which auto-injects X-Ray trace IDs for correlation:
```typescript
import { tracer } from '@its/chassislibs';
const logger = tracer.getLogger();

// ✅ GOOD — structured, trace-correlated
logger.info('User created', { userId, email });
logger.error('Failed to create user', { error, userId });

// ❌ BAD — unstructured, no trace ID
console.log('User created:', user);
```

Log: IDs, counts, status codes, durations, error types
Never log: full bodies, PII, secrets, large arrays

Enforce with ESLint `no-console: error` rule (see rule 25).

---

## HTTP Clients & Resilience

### 24. ChassisLibs HTTP Clients
**ALWAYS use ChassisLibs HTTP clients for outbound APIs. Do NOT use axios, fetch, or node-fetch directly.**

```typescript
import { RESTClient, SOAPClient, XMLClient } from '@its/chassislibs';

const client = new RESTClient(baseUrl, securityOptions, circuitBreakerOptions);
```

Benefits:
- Built-in circuit breakers
- Exponential backoff with jitter
- Automatic X-Ray tracing
- Not tightly coupled to axios

Security schemes: BearerToken, ApiKey, BasicAuth, StaticHeader

---

## Infrastructure & Deployment

### 25. Infrastructure as Code - Zero Tolerance
**ALL infrastructure MUST be in CloudFormation/SAM.**

- ZERO manual AWS console changes
- Multi-stack pattern: SSM, DynamoDB, SQS, Lambda, API Gateway
- Use CloudFormation exports for cross-stack references
- Environment isolation via multi-account strategy

### 26. TypeScript with ES Modules
- TypeScript required (NOT JavaScript)
- Object-oriented first
- ES Modules (`"type": "module"` in package.json) with `.js` extensions in imports
- Strict TypeScript configuration (see below)

**Required tsconfig.json settings:**
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "declaration": true,
    "sourceMap": true,
    "resolveJsonModule": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  }
}
```

**Required: ESLint + Prettier**
All projects MUST include an ESLint config (`.eslintrc.cjs` recommended for `"type": "module"`) and a `.prettierrc` config file.

Key ESLint rules (enforced):
- `no-console: error` — enforce structured logging
- `@typescript-eslint/no-explicit-any: error`
- `@typescript-eslint/explicit-function-return-type: error`
- `eqeqeq: ["error", "always"]`
- `no-shadow: error`

**Required: Package naming**
Use scoped names: `@its/{service-name}` (e.g., `@its/comments-service`).

**Required: Middy version consistency**
All `@middy/*` packages MUST use the same major version (currently `^6.0.0`). Do NOT mix v4/v5/v6.

---

## Development Workflow

### 27. Work Item Creation Before Code Changes
**CRITICAL: Create a work item BEFORE any code changes.**

Azure DevOps is the default tracker. Jira is permitted only when the work itself is tracked in Jira (e.g. changes to ITS.Standards under a Jira story). See the consuming repo's CONTRIBUTING.md for the full policy.

Process:
1. Create a work item:
   - ADO (default): Bug, Task, User Story, or Feature — note the work item number (e.g. `71548`).
   - Jira (only when work is Jira-tracked): note the Jira key (e.g. `BOOK-146`).
2. Create a branch (see rule 28).
3. Begin coding.

### 28. Branch Naming Convention
**Format:**
- ADO-tracked work: `workitem/{ADO-number}-{brief-description}`
- Jira-tracked work: `story/{JIRA-ID}-{brief-description}`

Examples:
- `workitem/71548-fix-chassis-error`
- `workitem/71700-add-event-notifications`
- `story/BOOK-146-chassislibs-legacy-language`

Use the Jira prefix only when the work item lives in Jira rather than ADO.

### 29. Daily Push Requirements
**Push branch to remote AT LEAST once per day when working.**

- Even if incomplete, push work-in-progress
- Use draft PRs for visibility
- Commit frequently with meaningful messages

### 30. Pull Request Requirements
**ALL PRs MUST meet these standards:**

- Title format:
  - ADO-tracked work: `[WorkItem #{number}] Description`
  - Jira-tracked work: `[{JIRA-ID}] Description` (e.g. `[BOOK-146] …`)
- Work item linked in PR body
- Detailed summary of changes
- Testing section completed
- OpenAPI spec updated (if API service)
- Commit messages reference the work item:
  - ADO: `Fixes #71548` (or `Related to #71548`)
  - Jira: `BOOK-146` in the footer (e.g. `Refs BOOK-146`)

### 31. Work Discovery Rule
**When discovering new work outside current scope, create a work item immediately (ADO by default; Jira if the surrounding work is Jira-tracked).**

Fix immediately if:
- Blocks current work
- Critical security issue
- Takes < 5 minutes

Create work item if:
- Doesn't block current work
- Requires significant refactoring
- Needs team discussion
- Outside current sprint scope

---

## Project Setup

### 32. "Pick Up and Run" Principle
**Any developer should be able to:**
1. Clone repository
2. Run single setup script
3. Have fully working dev environment
4. Run tests, build, lint successfully

Target setup time: < 5 minutes

Required scripts directory with:
- `setup.cjs` or `setup.sh` - Complete environment setup
- `auth-azure.sh` - Azure DevOps PAT authentication
- `check-docs.cjs` - Documentation freshness checker
- `verify-setup.cjs` - Verification of setup

Required files:
- `DEV_SETUP.md` - Comprehensive setup guide
- `.env.example` - Environment variable template
- `.npmrc.example` - npm configuration template

---

## Automation & CI/CD

### 33. Build Automation
**Required npm scripts:**

```json
{
  "scripts": {
    "test": "jest --coverage",
    "test:watch": "jest --watch",
    "test:ci": "jest --ci --coverage --maxWorkers=2",
    "test:integration": "jest --config jest.integration.config.js",
    "lint": "eslint . --ext .ts,.tsx,.js,.jsx",
    "lint:fix": "eslint . --ext .ts,.tsx,.js,.jsx --fix",
    "build": "npm run lint && npm run test && npm run compile",
    "prebuild": "npm run lint",
    "precommit": "npm run lint && npm run test",
    "docs:validate": "swagger-cli validate docs/openapi.yaml",
    "docs:serve": "swagger-ui-watcher docs/openapi.yaml"
  }
}
```

### 34. Build Failure Policy
- Build MUST fail if tests fail
- Build MUST fail if linting fails
- NO bypassing failures to "fix later"
- Use a single Jest configuration source (prefer `jest.config.cjs`); do not define `jest` in `package.json` when a `jest.config.*` file exists

### 35. AWS SDK v3 Required
**All new services MUST use AWS SDK v3 (`@aws-sdk/*` packages). SDK v2 (`aws-sdk`) is prohibited.**

- Import individual service clients: `@aws-sdk/client-dynamodb`, `@aws-sdk/client-ssm`
- Use `@aws-sdk/lib-dynamodb` for DynamoDB document client
- NEVER import the monolithic `aws-sdk` (v2) package
- Existing services on v2: migrate as part of next significant change

### 36. Security: SBOM and Vulnerability Scanning
**All services MUST include dependency auditing in CI/CD.**

- `npm audit` MUST run in CI — builds fail on high/critical vulnerabilities
- Pin dependency versions (no `^` or `~` for production dependencies)
- Use `npm ci` (not `npm install`) in CI for reproducible builds
- NEVER ignore audit findings without a documented exception in `.nsprc`
- Required scripts: `audit`, `audit:fix`, `audit:ci`

---

## Production Services Only

**Additional requirements for production services (NOT libraries):**
- Correlation IDs (`X-Correlation-ID` header on all requests)
- Metrics endpoint (`/metrics` in Prometheus format)
- Enhanced health checks (verify downstream dependencies)
- PII encryption at rest (KMS customer-managed keys)
- GDPR endpoints (`/admin/gdpr/anonymize`, `/admin/gdpr/user-data`)
- DLQ on all SQS queues with replay endpoint
- DynamoDB point-in-time recovery enabled
- Documented RTO/RPO targets in README

---

## Resources

- **ChassisLibs:** https://dev.azure.com/ITS-Enterprise/ITSDev/_git/ITS.ChassisLibs
- **Azure DevOps:** https://dev.azure.com/ITS-Enterprise/ITSDev
- **Support:** #its-dev Slack channel

---

**Migration Note:** v3.0 consolidated WARP.md v1.0 + ITS_GLOBAL_DEVELOPMENT_RULES.md v2.2 (Work Item #72710).  
v3.1 added ChassisLibs foundation rule (rule 0), explicit tsconfig/ESLint/Prettier requirements, /health endpoint, X-Ray SAM config, Middy version consistency, and package naming convention.  
v3.2 added REST API resource design rules (URL structure, cursor pagination, sensitive data redaction, idempotency) from REST_API_STANDARDS.md; removed redundant Quick Reference and Enforcement sections; consolidated circuit breaker rule into HTTP clients; removed non-actionable time tracking rule (Work Item #75584).
v3.3 added AWS SDK v3 requirement (rule 35) and SBOM/vulnerability scanning (rule 36) from WARP.md v3.1 (Work Item #76332).
v3.4 is a housekeeping update (link/path alignment), no standard changes (Work Item #76332). v3.4.1 updates header source reference to WARP.md v3.1.2 (Work Item #76332). v3.4.2 narrows Applicability + Rule 0 to ADO-hosted services and re-points the Source header to WARP.md v3.1.4 (Jira BOOK-146). v3.4.3 cascades the CONTRIBUTING.md Jira allowance into rules 27 (work item creation), 28 (branch naming), 30 (PR title + commit refs), and 31 (work discovery) so downstream consumers of this ruleset stop rejecting `story/{JIRA-ID}` branches and `[JIRA-ID]` PR titles (Jira BOOK-146).
