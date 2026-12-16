import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const rawDatabaseUrl = (process.env['DATABASE_URL'] || '').trim();
    const isValidPostgresUrl = /^postgres(ql)?:\/\//i.test(rawDatabaseUrl);
    if (rawDatabaseUrl && !isValidPostgresUrl) {
      console.warn(
        'Ignoring DATABASE_URL because it is not a valid postgres:// or postgresql:// URI; falling back to SQL_* configuration.',
      );
    }
    global._postgresPool = isValidPostgresUrl
      ? new Pool({
          connectionString: rawDatabaseUrl,
          ssl: process.env['SQL_SSL'] === 'false' ? false : { rejectUnauthorized: false },
          max: 10,
          connectionTimeoutMillis: 30000,
        })
      : new Pool({
          host: process.env['SQL_HOST'],
          port: process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : undefined,
          user: process.env['SQL_USER'],
          password: process.env['SQL_PASSWORD'],
          database: process.env['SQL_DB_NAME'],
          ssl: process.env['SQL_SSL'] === 'true' ? { rejectUnauthorized: false } : undefined,
          max: 10,
          connectionTimeoutMillis: 30000,
        });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
