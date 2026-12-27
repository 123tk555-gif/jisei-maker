// ギャラリーの表を作る。DATABASE_URL は .env.local に書いておく（npm run db:migrate）
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL がありません');
const sql = neon(url);
const statements = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
  .replace(/^\s*--.*$/gm, '')
  .split(';')
  .map((statement) => statement.trim())
  .filter(Boolean);
await sql.transaction(statements.map((statement) => sql.query(statement)));
process.stdout.write(`${statements.length} 個の文を流しました\n`);
