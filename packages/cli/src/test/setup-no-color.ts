import { configureTheme } from '../ui/theme.js';

process.env.NO_COLOR = '1';
delete process.env.FORCE_COLOR;

configureTheme({
  noColor: true,
  machineOutput: true,
  isTTY: false,
});
