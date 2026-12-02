import { Pool, type QueryResult, type QueryResultRow } from 'pg';

export interface QueryExecutor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

let pool: Pool | null = null;

/**
 * DATABASE_URL 환경 변수가 설정되어 있는지 확인합니다.
 */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

/**
 * DATABASE_URL 환경 변수를 사용해 PostgreSQL 연결 풀을 반환합니다.
 * 연결 문자열이나 인증 정보는 절대 로그로 출력하지 않습니다.
 */
export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL 환경 변수가 설정되지 않았습니다.');
  }

  if (!pool) {
    const requiresSsl =
      connectionString.includes('sslmode=require') || connectionString.includes('.neon.tech');

    pool = new Pool({
      connectionString,
      ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
    });
  }

  return pool;
}

/**
 * 데이터베이스 연결 상태를 안전하게 확인합니다.
 */
export async function checkDatabaseHealth(): Promise<'connected' | 'not_configured' | 'unavailable'> {
  if (!isDatabaseConfigured()) {
    return 'not_configured';
  }

  try {
    await getPool().query('SELECT 1');
    return 'connected';
  } catch {
    return 'unavailable';
  }
}
