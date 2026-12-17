import { activityIdentifier, safeActivityHref } from './activity';

/** Cookie-only, same-origin session renewal for independently shipped modules. */
export function createModuleBrowserSession(options: {
  moduleId: string;
  apiPrefix?: string;
  fetch?: typeof fetch;
}) {
  const id = activityIdentifier(options.moduleId);
  const prefix = safeActivityHref(options.apiPrefix ?? '/api/v1').replace(
    /\/$/,
    '',
  );
  if (prefix.includes('?') || prefix.includes('#'))
    throw new TypeError('Invalid API prefix');
  const transport = options.fetch ?? fetch;
  let inFlight: Promise<void> | undefined;
  const request = (path: string, method = 'GET') => {
    const init = {
      method,
      credentials: 'same-origin' as const,
      cache: 'no-store' as const,
      redirect: 'error' as const,
      signal: AbortSignal.timeout(10000),
      ...(method === 'POST'
        ? { headers: { 'Content-Type': 'application/json' }, body: '{}' }
        : {}),
    };
    return transport(prefix + path, init);
  };
  const unavailable = (status: number) =>
    Object.assign(new Error('Abra este módulo pela EEVEE e entre novamente.'), {
      status,
    });
  async function renew() {
    let response = await request(`/platform/modules/${id}/session`);
    if (response.status === 401) {
      const renewal = await request('/auth/refresh', 'POST');
      if (
        !renewal.ok &&
        !(renewal.status === 409 && (await request('/auth/me')).ok)
      )
        throw unavailable(401);
      response = await request(`/platform/modules/${id}/session`);
    }
    if (!response.ok) throw unavailable(response.status);
  }
  return {
    ensure(): Promise<void> {
      if (!inFlight)
        inFlight = renew().finally(() => {
          inFlight = undefined;
        });
      return inFlight;
    },
  };
}
