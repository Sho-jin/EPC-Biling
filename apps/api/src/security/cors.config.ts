const DEVELOPMENT_ORIGINS = ['https://epc-biling.sjindal3-be23.workers.dev', 'http://localhost:5173'];

export function resolveAllowedOrigins(configuredOrigins: string | undefined, nodeEnv: string | undefined): string[] {
  if (nodeEnv === 'production' && !configuredOrigins?.trim()) {
    throw new Error('CORS_ORIGIN must be explicitly configured in production');
  }
  const candidates = configuredOrigins?.trim()
    ? configuredOrigins.split(',').map((v) => v.trim()).filter(Boolean)
    : DEVELOPMENT_ORIGINS;
  if (!candidates.length) throw new Error('At least one CORS origin must be configured');
  const normalized = candidates.map((candidate) => {
    if (candidate === '*' || candidate === 'null') throw new Error('Wildcard and null CORS origins are not permitted');
    let parsed: URL;
    try { parsed = new URL(candidate); } catch { throw new Error(`Invalid CORS origin: ${candidate}`); }
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password ||
        parsed.pathname !== '/' || parsed.search || parsed.hash) {
      throw new Error(`CORS entries must be exact HTTP(S) origins: ${candidate}`);
    }
    return parsed.origin;
  });
  return [...new Set(normalized)];
}
