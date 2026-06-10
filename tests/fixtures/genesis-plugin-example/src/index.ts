import type { GenesisPlugin } from '@genesis/engine';
import { EXAMPLE001 } from './rules/EXAMPLE-001.js';
import { summaryFormatter } from './formatters/summary.js';
import { reportCommand } from './commands/report.js';

export const plugin: GenesisPlugin = {
  rules: [EXAMPLE001],
  formatters: [summaryFormatter],
  commands: [reportCommand],
  configDefaults: {
    rules: {
      'EXAMPLE-001': {
        enabled: true,
        severity: 'warning',
        config: {
          requireReadme: true,
        },
      },
    },
    output: {
      format: 'summary',
    },
  },
};

export default plugin;
