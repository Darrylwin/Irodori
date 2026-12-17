type Level = 'info' | 'warn' | 'error';

/**
 * Path only: a query string can carry a secret. Invite tokens are secrets too,
 * so the segment after /invites/ is masked.
 */
export function sanitizeUrl(url: string | undefined): string {
  const path = (url ?? '').split('?')[0] ?? '';
  return path.replace(/(\/invites\/)[^/]+/g, '$1:token');
}

export function levelForStatus(
  status: number,
  error: Error | undefined,
): Level {
  if (error !== undefined || status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

interface LoggedRequest {
  id?: unknown;
  method?: string;
  url?: string;
}

interface LoggedResponse {
  statusCode?: number;
}

/** Whitelist: headers, addresses and ports never reach the logs. */
export function serializeRequest(req: LoggedRequest) {
  return { id: req.id, method: req.method, url: sanitizeUrl(req.url) };
}

export function serializeResponse(res: LoggedResponse) {
  return { statusCode: res.statusCode };
}
