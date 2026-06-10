import ora from 'ora';

export interface SpinnerOptions {
  quiet?: boolean;
  machineOutput?: boolean;
  format?: string | undefined;
  isTTY?: boolean;
}

/** Resolve whether spinners should be enabled for the current command invocation. */
export function shouldUseSpinner(options: SpinnerOptions = {}): boolean {
  if (options.quiet || options.machineOutput) {
    return false;
  }

  const format = (options.format ?? '').toLowerCase();
  if (format === 'json' || format === 'ado') {
    return false;
  }

  const isTTY = options.isTTY ?? Boolean(process.stdout.isTTY);
  return isTTY;
}

/** Execute async work with an ora spinner when the terminal mode permits it. */
export async function withSpinner<T>(
  text: string,
  work: () => Promise<T>,
  options: SpinnerOptions = {},
): Promise<T> {
  if (!shouldUseSpinner(options)) {
    return await work();
  }

  const spinner = ora(text).start();
  try {
    const value = await work();
    spinner.succeed(text);
    return value;
  } catch (error) {
    spinner.fail(text);
    throw error;
  }
}
