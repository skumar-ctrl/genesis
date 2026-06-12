import { ARCH001 } from './rules/architecture/ARCH-001.js';
import { ARCH002 } from './rules/architecture/ARCH-002.js';
import { ARCH003 } from './rules/architecture/ARCH-003.js';
import { ARCH004 } from './rules/architecture/ARCH-004.js';
import { ARCH005 } from './rules/architecture/ARCH-005.js';
import { ARCH006 } from './rules/architecture/ARCH-006.js';
import { ARCH007 } from './rules/architecture/ARCH-007.js';
import { ARCH008 } from './rules/architecture/ARCH-008.js';
import { API001 } from './rules/api/API-001.js';
import { API002 } from './rules/api/API-002.js';
import { API003 } from './rules/api/API-003.js';
import { API004 } from './rules/api/API-004.js';
import { API005 } from './rules/api/API-005.js';
import { API006 } from './rules/api/API-006.js';
import { API007 } from './rules/api/API-007.js';
import { API008 } from './rules/api/API-008.js';
import { API009 } from './rules/api/API-009.js';
import { API010 } from './rules/api/API-010.js';
import { API011 } from './rules/api/API-011.js';
import { API012 } from './rules/api/API-012.js';
import { API013 } from './rules/api/API-013.js';
import { API014 } from './rules/api/API-014.js';
import { DATA001 } from './rules/data/DATA-001.js';
import { DATA002 } from './rules/data/DATA-002.js';
import { DATA003 } from './rules/data/DATA-003.js';
import { DATA004 } from './rules/data/DATA-004.js';
import { DATA005 } from './rules/data/DATA-005.js';
import { OBS001 } from './rules/observability/OBS-001.js';
import { OBS002 } from './rules/observability/OBS-002.js';
import { OBS003 } from './rules/observability/OBS-003.js';
import { OBS004 } from './rules/observability/OBS-004.js';
import { OBS005 } from './rules/observability/OBS-005.js';
import { OBS006 } from './rules/observability/OBS-006.js';
import { OBS007 } from './rules/observability/OBS-007.js';
import { INFRA001 } from './rules/infrastructure/INFRA-001.js';
import { INFRA002 } from './rules/infrastructure/INFRA-002.js';
import { INFRA003 } from './rules/infrastructure/INFRA-003.js';
import { INFRA004 } from './rules/infrastructure/INFRA-004.js';
import { INFRA005 } from './rules/infrastructure/INFRA-005.js';
import { INFRA006 } from './rules/infrastructure/INFRA-006.js';
import { INFRA007 } from './rules/infrastructure/INFRA-007.js';
import { INFRA008 } from './rules/infrastructure/INFRA-008.js';
import { INFRA009 } from './rules/infrastructure/INFRA-009.js';
import { SEC001 } from './rules/security/SEC-001.js';
import { SEC002 } from './rules/security/SEC-002.js';
import { SEC003 } from './rules/security/SEC-003.js';
import { TEST001 } from './rules/testing/TEST-001.js';
import { TEST002 } from './rules/testing/TEST-002.js';
import { TEST003 } from './rules/testing/TEST-003.js';
import { TEST004 } from './rules/testing/TEST-004.js';
import { TEST005 } from './rules/testing/TEST-005.js';
import { FLOW001 } from './rules/workflow/FLOW-001.js';
import { FLOW002 } from './rules/workflow/FLOW-002.js';
import { FLOW003 } from './rules/workflow/FLOW-003.js';
import { SETUP001 } from './rules/setup/SETUP-001.js';
import { SETUP002 } from './rules/setup/SETUP-002.js';
import { SETUP003 } from './rules/setup/SETUP-003.js';
import { SETUP004 } from './rules/setup/SETUP-004.js';
import { SETUP005 } from './rules/setup/SETUP-005.js';
import { SYNC001 } from './rules/sync/SYNC-001.js';
import { SYNC002 } from './rules/sync/SYNC-002.js';
import { SYNC003 } from './rules/sync/SYNC-003.js';
import { SYNC004 } from './rules/sync/SYNC-004.js';
import { SYNC005 } from './rules/sync/SYNC-005.js';
import { PROD001 } from './rules/production/PROD-001.js';
import { PROD002 } from './rules/production/PROD-002.js';
import { PROD003 } from './rules/production/PROD-003.js';
import { PROD004 } from './rules/production/PROD-004.js';
import { PROD005 } from './rules/production/PROD-005.js';
import { PROD006 } from './rules/production/PROD-006.js';
import { PROD007 } from './rules/production/PROD-007.js';
import { PROD008 } from './rules/production/PROD-008.js';
import { PROD009 } from './rules/production/PROD-009.js';
import type { Rule, GenesisPlugin } from '@genesis/engine';

export const rules: Rule[] = [
  ARCH001, ARCH002, ARCH003, ARCH004, ARCH005, ARCH006, ARCH007, ARCH008,
  API001, API002, API003, API004, API005, API006, API007, API008,
  API009, API010, API011, API012, API013, API014,
  DATA001, DATA002, DATA003, DATA004, DATA005,
  OBS001, OBS002, OBS003, OBS004, OBS005, OBS006, OBS007,
  INFRA001, INFRA002, INFRA003, INFRA004, INFRA005, INFRA006, INFRA007, INFRA008, INFRA009,
  SEC001, SEC002, SEC003,
  TEST001, TEST002, TEST003, TEST004, TEST005,
  FLOW001, FLOW002, FLOW003,
  SETUP001, SETUP002, SETUP003, SETUP004, SETUP005,
  SYNC001, SYNC002, SYNC003, SYNC004, SYNC005,
  PROD001, PROD002, PROD003, PROD004, PROD005, PROD006, PROD007, PROD008, PROD009,
];

export const plugin: GenesisPlugin = { rules };
export default plugin;
