import { neon } from '@neondatabase/serverless';
import { AppError } from './errors.js';

const TIMEOUT_MS = 10_000;

export interface Db {
  query: <T>(text: string, params: unknown[]) => Promise<T[]>;
}

let replacement: Db | null = null;

/** テストや手元の開発で、本番のデータベースの代わりを使う。null で元に戻す */
export function setDb(db: Db | null) {
  replacement = db;
}

/** 1 つの文を流す。失敗は、値を含みうる文を出さず、種類だけを記録する */
export async function query<T>(text: string, params: unknown[] = []): Promise<T[]> {
  try {
    return await (replacement ?? connect()).query<T>(text, params);
  } catch (error) {
    const { name, code } = error as { name?: unknown; code?: unknown };
    console.error('データベースのエラー', { name, code });
    throw new AppError('gallery_failed');
  }
}

function connect(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw Object.assign(new Error(), { code: 'DATABASE_URL がない' });
  const sql = neon(url);
  return {
    query: async <T>(text: string, params: unknown[]) => {
      const fetchOptions = { signal: AbortSignal.timeout(TIMEOUT_MS) };
      return (await sql.query(text, params, { fetchOptions })) as T[];
    },
  };
}
