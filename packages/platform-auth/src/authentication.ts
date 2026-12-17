import { assertTokenContext, requireApplicationContext } from './context';
import { authenticateCredentials } from './credentials';
import { createPrincipal } from './principal';
import type {
  ApplicationContext,
  Authentication,
  AuthenticationOptions,
  Compatibility,
} from './types';

/**
 * Shares login/token orchestration only. Each application injects its own
 * account repository, password verifier, JWT port (key and algorithm) and
 * identity/claim mapping. Issued tokens carry the trusted application/realm.
 */
export function createAuthentication<
  Account,
  Claims extends object = Record<string, unknown>,
>(options: AuthenticationOptions<Account, Claims>): Authentication<Claims> {
  const context: ApplicationContext = requireApplicationContext(options);
  const {
    repository,
    password,
    jwt,
    identity,
    claims = () => ({}) as Claims,
    validateClaims = () => true,
  } = options;
  const hasPorts =
    typeof repository?.findByLogin === 'function' &&
    typeof password?.verify === 'function' &&
    typeof jwt?.sign === 'function' &&
    typeof jwt?.verify === 'function' &&
    typeof identity === 'function';
  if (!hasPorts) {
    throw new TypeError(
      'Application-owned repository, password, JWT and identity ports are required',
    );
  }

  return Object.freeze({
    async login(login: string, secret: string) {
      const account = await authenticateCredentials(
        { repository, password },
        login,
        secret,
      );
      if (!account) {
        return null;
      }
      const principal = createPrincipal(context, identity(account));
      const token = await jwt.sign({ ...claims(account), ...context });
      return { token, principal };
    },

    verifyToken(token: string, compatibility?: Compatibility): Claims {
      if (typeof token !== 'string' || !token) {
        throw new Error('Missing token');
      }
      const decoded = jwt.verify(token);
      assertTokenContext(decoded, context, compatibility);
      if (!validateClaims(decoded)) {
        throw new Error('Invalid application token claims');
      }
      return decoded;
    },
  });
}
