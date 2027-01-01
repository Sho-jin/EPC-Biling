import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool;
  public db: NodePgDatabase<typeof schema>;

  constructor() {
    const rawConnectionString = process.env.DATABASE_URL;
    if (!rawConnectionString) throw new Error('DATABASE_URL must be configured before starting the API');
    const parsedUrl = new URL(rawConnectionString);
    parsedUrl.searchParams.delete('sslmode');
    const isLocal = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';
    this.pool = new Pool({
      connectionString: parsedUrl.toString(), max: 20, idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000, ssl: isLocal ? false : { rejectUnauthorized: false },
    });
    this.db = drizzle(this.pool, { schema });
    this.logger.log('DatabaseService initialized with connection pool');
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
    this.logger.log('Database connection pool closed');
  }

  getPool(): Pool { return this.pool; }

  async runInitialMigration(): Promise<void> {
    const migrationPath = path.join(__dirname, 'migrations', '0001_initial_schema_and_triggers.sql');
    if (fs.existsSync(migrationPath)) {
      const sql = fs.readFileSync(migrationPath, 'utf8');
      const client = await this.pool.connect();
      try {
        await client.query(sql);
        this.logger.log('Successfully applied initial schema and triggers migration');
      } catch (err) {
        this.logger.error('Failed to apply initial schema migration', err);
        throw err;
      } finally { client.release(); }
    }
  }

  async withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
}
