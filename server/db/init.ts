import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, isDatabaseConfigured } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function initDatabase(): Promise<void> {
  if (!isDatabaseConfigured()) {
    console.error('DATABASE_URL 환경 변수가 설정되지 않아 테이블을 생성할 수 없습니다.');
    process.exitCode = 1;
    return;
  }

  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = await readFile(schemaPath, 'utf-8');
  const client = await getPool().connect();

  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('데이터베이스 테이블 생성이 완료되었습니다.');
  } catch {
    await client.query('ROLLBACK');
    console.error('데이터베이스 테이블 생성 중 오류가 발생했습니다.');
    process.exitCode = 1;
  } finally {
    client.release();
    await getPool().end();
  }
}

void initDatabase();
