import dayjs from 'dayjs';

type LogLevel = 'info' | 'warn' | 'error' | 'debug';

const COLORS: Record<LogLevel, string> = {
  info: '\x1b[36m',
  warn: '\x1b[33m',
  error: '\x1b[31m',
  debug: '\x1b[90m',
};
const RESET = '\x1b[0m';

function log(level: LogLevel, agent: string, message: string, data?: unknown) {
  const timestamp = dayjs().format('YYYY-MM-DD HH:mm:ss');
  const color = COLORS[level];
  const prefix = `${color}[${timestamp}] [${level.toUpperCase()}] [${agent}]${RESET}`;
  console.log(`${prefix} ${message}`);
  if (data) {
    console.log(`${color}  └─${RESET}`, JSON.stringify(data, null, 2));
  }
}

export function createLogger(agent: string) {
  return {
    info: (msg: string, data?: unknown) => log('info', agent, msg, data),
    warn: (msg: string, data?: unknown) => log('warn', agent, msg, data),
    error: (msg: string, data?: unknown) => log('error', agent, msg, data),
    debug: (msg: string, data?: unknown) => log('debug', agent, msg, data),
  };
}
