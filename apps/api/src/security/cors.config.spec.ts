import { resolveAllowedOrigins } from './cors.config';

describe('resolveAllowedOrigins', () => {
  it('requires an explicit production allowlist', () => {
    expect(() => resolveAllowedOrigins(undefined, 'production')).toThrow('CORS_ORIGIN must be explicitly configured in production');
  });
  it('normalizes and deduplicates exact origins', () => {
    expect(resolveAllowedOrigins('https://example.com, https://example.com/,http://localhost:5173', 'production'))
      .toEqual(['https://example.com', 'http://localhost:5173']);
  });
  it('rejects wildcard and null origins', () => {
    expect(() => resolveAllowedOrigins('*', 'production')).toThrow('Wildcard and null CORS origins are not permitted');
  });
  it('rejects paths and non-HTTP protocols', () => {
    expect(() => resolveAllowedOrigins('https://example.com/app', 'production')).toThrow();
    expect(() => resolveAllowedOrigins('file://example.com', 'production')).toThrow();
  });
  it('uses development defaults outside production', () => {
    expect(resolveAllowedOrigins(undefined, 'development')).toEqual([
      'https://epc-biling.sjindal3-be23.workers.dev', 'http://localhost:5173',
    ]);
  });
});
