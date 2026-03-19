import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(__dirname, '../../data');
const KNOWLEDGE_DIR = path.resolve(__dirname, '../../knowledge');

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function readJsonFile<T>(filePath: string, defaultValue: T): T {
  try {
    if (!fs.existsSync(filePath)) return defaultValue;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return defaultValue;
  }
}

export function writeJsonFile(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

export function getDataPath(...segments: string[]): string {
  const p = path.join(DATA_DIR, ...segments);
  ensureDir(path.dirname(p));
  return p;
}

export function getKnowledgePath(accountId: string, ...segments: string[]): string {
  const p = path.join(KNOWLEDGE_DIR, 'accounts', accountId, ...segments);
  ensureDir(path.dirname(p));
  return p;
}

export function getTemplatePath(...segments: string[]): string {
  return path.join(KNOWLEDGE_DIR, 'templates', 'default', ...segments);
}

export function appendToJsonArray<T>(filePath: string, item: T): void {
  const arr = readJsonFile<T[]>(filePath, []);
  arr.push(item);
  writeJsonFile(filePath, arr);
}
