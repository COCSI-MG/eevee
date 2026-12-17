import type { CredentialPorts } from './types';

/**
 * Looks up an account and awaits password verification.
 * Resolves to the account on success and `null` on any credential mismatch.
 * Applications keep their own session lifecycle.
 */
export async function authenticateCredentials<Account>(
  { repository, password }: CredentialPorts<Account>,
  login: unknown,
  secret: unknown,
): Promise<Account | null> {
  if (
    typeof repository?.findByLogin !== 'function' ||
    typeof password?.verify !== 'function'
  ) {
    throw new TypeError('Application-owned credential ports are required');
  }
  if (typeof login !== 'string' || typeof secret !== 'string') {
    return null;
  }

  const account = await repository.findByLogin(login);
  if (!account) {
    return null;
  }
  return (await password.verify(secret, account)) ? account : null;
}
