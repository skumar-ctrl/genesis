import type { CommandPlugin, RuleContext } from '@genesis/engine';
import { join } from 'path';
import { writeFile } from 'fs/promises';

export const reportCommand: CommandPlugin = {
  name: 'report',
  description: 'Write a simple plugin report file',
  async handler(args: Record<string, unknown>, context: RuleContext): Promise<void> {
    const outputPath = join(context.projectRoot, 'plugin-report.json');
    await writeFile(outputPath, JSON.stringify({ args, from: 'genesis-plugin-example' }, null, 2), 'utf-8');
  },
};
