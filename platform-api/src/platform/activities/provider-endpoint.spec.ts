import { validateProviderEndpoint } from './provider-endpoint';

const config = (values: Record<string, string> = {}) => ({ get: (key: string): any => values[key] });
const local = { ENV: 'local', NODE_ENV: 'development', ACTIVITY_ALLOW_LOCAL_HTTP: 'true' };
describe('activity provider transport policy', () => {
  it('accepts reviewed HTTPS and qualified cluster services', () => {
    for (const url of ['https://provider.example/api', 'http://espeon.eevee.svc:3000/api'])
      expect(() => validateProviderEndpoint(url, config())).not.toThrow();
  });
  it('requires the local environment and an explicit opt-in for loopback HTTP', () => {
    for (const host of ['localhost', '127.0.0.1']) {
      const url = `http://${host}:3200/activity-provider/v1`;
      expect(() => validateProviderEndpoint(url, config(local))).not.toThrow();
      for (const values of [{}, { ...local, ACTIVITY_ALLOW_LOCAL_HTTP: 'false' },
        { ...local, ENV: 'production' }, { ...local, NODE_ENV: 'production' }])
        expect(() => validateProviderEndpoint(url, config(values))).toThrow();
    }
  });
  it('keeps arbitrary HTTP destinations and credential/query-bearing URLs rejected', () => {
    for (const url of ['http://192.168.1.2:3200', 'http://localhost.example:3200',
      'http://user:pass@localhost:3200', 'http://localhost:3200/?token=x',
      'http://localhost:3200/#x', 'ftp://localhost:3200'])
      expect(() => validateProviderEndpoint(url, config(local))).toThrow();
  });
});
