# Operations Hand‑off Runbook – OCI Ubuntu ARM64 (`VM.Standard.A1.Flex`)

**Branch**: `feature/full-integration` – `https://github.com/Sho-jin/EPC-Biling.git`

---

## 1️⃣  Environment & Restore Workflow

```bash
# Load the environment variables (single source of truth)
set -a && source ~/epc-billflow/.env && set +a
# → POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB, BACKUP_PATH, … are now exported
```

### 1.1 Create a temporary restore database

```bash
# Create a throw‑away DB called temp_restore_db inside the Postgres container
docker exec epc_postgres createdb -U "$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" temp_restore_db
```

### 1.2 Restore a backup into the temporary DB

```bash
# Pick the latest backup (or any .sql.gz you want to test)
LATEST=$(ls -1t ~/epc-billflow/backup/*.sql.gz | head -n1)

# Stream the gzip into psql targeting the temporary DB
gunzip -c "$LATEST" |
  docker exec -i -e PGPASSWORD="$POSTGRES_PASSWORD" epc_postgres \
  psql -U "$POSTGRES_USER" -d temp_restore_db
```

### 1.3 Validate the restored data (quick sanity checks)

```bash
# Example sanity check – count rows in a core table
docker exec epc_postgres psql -U "$POSTGRES_USER" -d temp_restore_db \
  -c "SELECT COUNT(*) FROM bills;"

# Or any query you know should return data, e.g. a specific bill ID
# docker exec epc_postgres psql -U "$POSTGRES_USER" -d temp_restore_db -c "SELECT * FROM bills WHERE id='demo-bill-id';"
```

If the queries return sensible results, the dump is healthy.

---

## 2️⃣  Production Database Overwrite (with API downtime protection)

> **Never overwrite the production database while the API container is handling traffic.**

### 2.1 Stop the API service

```bash
docker compose -f infra/docker-compose.yml stop api
```

### 2.2 Overwrite the production DB

```bash
# Drop the existing production DB (use with extreme caution)
docker exec epc_postgres dropdb -U "$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" "$POSTGRES_DB"

# Re‑create it
docker exec epc_postgres createdb -U "$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" "$POSTGRES_DB"

# Restore the same backup (or a different one) into the fresh DB
gunzip -c "$LATEST" |
  docker exec -i -e PGPASSWORD="$POSTGRES_PASSWORD" epc_postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

### 2️⃣ Start the API service again

```bash
docker compose -f infra/docker-compose.yml start api
```

### 2️⃣ Post‑restore health verification

```bash
# API health (NestJS) – uses the Node one‑liner because the runtime image lacks curl
docker exec epc_api node -e "require('http').get('http://localhost:3000/api/v1/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

# Nginx HTTPS health‑check (self‑signed, ignore verification)
curl -k -f https://localhost/healthz
```

Both commands must exit with status 0. If they do, the live service is healthy.

### 2️⃣ Clean up the temporary DB

```bash
docker exec epc_postgres dropdb -U "$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" temp_restore_db
```

---

## 3️⃣  Final Hand‑off Checks (run by the receiving ops engineer)

```bash
# 1️⃣ Secure the environment file
chmod 600 ~/epc-billflow/.env && ls -l ~/epc-billflow/.env
# → -rw-------

# 2️⃣ Verify every backup archive is a valid gzip file
gzip -t ~/epc-billflow/backup/*.sql.gz
# (no output = success)

# 3️⃣ Ensure the 14‑day cleanup script is executable
test -x /etc/cron.daily/epc_backup_cleanup && echo "Cleanup script executable ✅"

# 4️⃣ Confirm a recent 6‑hourly dump exists
LATEST_BACKUP=$(ls -1t ~/epc-billflow/backup/epc_billflow_*.sql.gz | head -n1)
ls -lh "$LATEST_BACKUP"
# Optionally verify it can be read
gzip -t "$LATEST_BACKUP"
```

If all steps succeed, the deployment is **production‑ready** and can be handed over to the operations team.

---

*Document version:* `2026‑11‑30`
*Author:* Antigravity automation

---
