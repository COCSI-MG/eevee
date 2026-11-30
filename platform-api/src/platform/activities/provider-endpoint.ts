/** Loopback HTTP is an explicit local-development exception, never a production setting. */
export function validateProviderEndpoint(
  value: string,
  config: { get<T = string>(key: string): T | undefined },
) {
  const endpoint = new URL(value);
  const localHttp =
    config.get('ENV') === 'local' &&
    config.get('NODE_ENV') !== 'production' &&
    config.get('ACTIVITY_ALLOW_LOCAL_HTTP') === 'true' &&
    ['localhost', '127.0.0.1'].includes(endpoint.hostname);
  if (
    endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
    !(endpoint.protocol === 'https:' ||
      (endpoint.protocol === 'http:' &&
        (/\.svc(?:\.cluster\.local)?$/.test(endpoint.hostname) || localHttp)))
  ) throw new Error('Invalid provider endpoint');
}
