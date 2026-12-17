/** Trusted application/realm pair owned by the server-side host. */
export interface ApplicationContext {
  application: string;
  realm: string;
}

/** Immutable, application-scoped identity created by a trusted adapter. */
export interface Principal extends ApplicationContext {
  subject: string;
  roles: readonly string[];
  permissions: readonly string[];
}

/** Identity data mapped from an application-owned account. */
export interface Identity {
  subject: string | number;
  roles?: string[];
  permissions?: string[];
}

/** Opt-in compatibility switches for token context validation. */
export interface Compatibility {
  allowLegacyUnscoped?: boolean;
}

export interface AccountRepository<Account> {
  findByLogin(login: string): Promise<Account | null | undefined>;
}

export interface PasswordVerifier<Account> {
  verify(secret: string, account: Account): boolean | Promise<boolean>;
}

export interface CredentialPorts<Account> {
  repository: AccountRepository<Account>;
  password: PasswordVerifier<Account>;
}

export interface JwtPort<Claims> {
  sign(claims: Claims & ApplicationContext): string | Promise<string>;
  verify(token: string): Claims;
}

export type AuthenticationOptions<Account, Claims> = ApplicationContext & {
  repository: AccountRepository<Account>;
  password: PasswordVerifier<Account>;
  jwt: JwtPort<Claims>;
  identity(account: Account): Identity;
  claims?(account: Account): Claims;
  validateClaims?(claims: Claims): boolean;
};

export interface LoginResult {
  token: string;
  principal: Principal;
}

export interface Authentication<Claims> {
  login(login: string, secret: string): Promise<LoginResult | null>;
  verifyToken(token: string, compatibility?: Compatibility): Claims;
}

export interface PermissionPolicy {
  allows(principal: Principal | null | undefined, permission: string): boolean;
}
