/* One-time, manually invoked first Super Administrator provisioning.
 * Required environment: DATABASE_URL, ADMIN_EMAIL, ADMIN_FULL_NAME,
 * ADMIN_PASSWORD, COMPANY_CODE, COMPANY_NAME.
 * Existing company and role records are reused without modification.
 */
const { Pool } = require('pg');
const argon2 = require('argon2');

async function main() {
  const required = ['DATABASE_URL', 'ADMIN_EMAIL', 'ADMIN_FULL_NAME', 'ADMIN_PASSWORD', 'COMPANY_CODE', 'COMPANY_NAME'];
  const missing = required.filter((key) => !String(process.env[key] || '').trim());
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);

  const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
  const fullName = process.env.ADMIN_FULL_NAME.trim();
  const companyCode = process.env.COMPANY_CODE.trim();
  const companyName = process.env.COMPANY_NAME.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (password.length < 16) throw new Error('ADMIN_PASSWORD must contain at least 16 characters.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('ADMIN_EMAIL must be a valid email address.');

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Prevent two operators from concurrently creating the first administrator.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('epc_billflow_super_admin_provisioning'))");

    const existingUser = await client.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [email]
    );
    if (existingUser.rowCount) {
      throw new Error('An account with ADMIN_EMAIL already exists. Provisioning stopped; no existing account was modified.');
    }

    let companyResult = await client.query('SELECT id FROM companies WHERE code = $1 LIMIT 1', [companyCode]);
    if (!companyResult.rowCount) {
      companyResult = await client.query(
        'INSERT INTO companies (code, name) VALUES ($1, $2) RETURNING id',
        [companyCode, companyName]
      );
    }

    let roleResult = await client.query('SELECT id FROM roles WHERE name = $1 LIMIT 1', ['SYSTEM_ADMIN']);
    if (!roleResult.rowCount) {
      await client.query(
        "INSERT INTO roles (name, description) VALUES ('SYSTEM_ADMIN', 'Platform Super Administrator') ON CONFLICT (name) DO NOTHING"
      );
      roleResult = await client.query('SELECT id FROM roles WHERE name = $1 LIMIT 1', ['SYSTEM_ADMIN']);
    }
    if (!roleResult.rowCount) throw new Error('SYSTEM_ADMIN role could not be created or located.');

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    const userResult = await client.query(
      `INSERT INTO users (company_id, role_id, full_name, email, password_hash, is_active)
       VALUES ($1, $2, $3, $4, $5, TRUE) RETURNING id, email`,
      [companyResult.rows[0].id, roleResult.rows[0].id, fullName, email, passwordHash]
    );

    await client.query('COMMIT');
    process.stdout.write(`Super Administrator created successfully. User ID: ${userResult.rows[0].id}; Email: ${userResult.rows[0].email}\n`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message || error}\n`);
  process.exitCode = 1;
});
