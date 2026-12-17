import {
  activityIdentifier,
  safeActivityHref,
  type PublicContentSchema,
} from './activity';

export const MODULE_ICON_IDS = [
  'terminal',
  'database',
  'book-open',
  'code',
  'calculator',
  'flask',
  'network',
  'clipboard-list',
  'puzzle',
] as const;
export type ModuleIconId = (typeof MODULE_ICON_IDS)[number];
export interface IntegrationModuleDefinition {
  id: string;
  label: string;
  description: string;
  icon: ModuleIconId;
  route: string;
  healthPath: string;
  status: 'active';
  allowedRoles: Array<'admin' | 'professor' | 'aluno'>;
}
export interface IntegrationManifestV1 {
  schemaVersion: 1;
  contract: {
    package: '@cocsi-mg/eevee-learning-module-contracts';
    version: '0.2.0';
    activityApiVersion: 1;
  };
  packageDefinitions: Record<string, string>;
  moduleDefinition: IntegrationModuleDefinition;
  routing: {
    frontendPort: number;
    backendPort: number;
    preservePrefix: boolean;
    websocketPort?: number;
  };
  provider?: {
    id: string;
    credentialEnv: string;
    schema: string;
    publicContentSchema?: PublicContentSchema;
    experience: {
      id: string;
      label: string;
      routePrefix: string;
      routeTemplate: string;
      capabilities: string[];
    };
  };
  experience?: {
    id: string;
    moduleId: string;
    label: string;
    credentialEnv: string;
    providerIds: string[];
    authoringProviderIds?: string[];
    defaultForProviders?: string[];
    allowClosedView?: boolean;
    routePrefix: string;
    routeTemplate: string;
    capabilitiesAny: string[][];
  };
}

/** Backend probe path derived from a parsed module's public route and routing contract. */
export function integrationHealthPath(manifest: IntegrationManifestV1): string {
  const { moduleDefinition, routing } = manifest;
  return routing.preservePrefix
    ? moduleDefinition.healthPath
    : moduleDefinition.healthPath.slice(`${moduleDefinition.route}api`.length);
}

function record(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Invalid integration manifest object');
  return value as Record<string, any>;
}
function keys(value: Record<string, any>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key)))
    throw new TypeError('Unknown integration manifest field');
}
function text(value: unknown, max: number) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\x00-\x1f]/.test(value)
  )
    throw new TypeError('Invalid integration manifest text');
}
function strings(value: unknown, max = 16): asserts value is string[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > max ||
    value.some(
      (item) => typeof item !== 'string' || !item.length || item.length > 128,
    )
  )
    throw new TypeError('Invalid integration manifest list');
}
/** Reviewed deployment metadata only. Never load a manifest from task content/browser input. */
export function parseIntegrationManifest(
  value: unknown,
): IntegrationManifestV1 {
  const input = record(value);
  keys(input, [
    '$schema',
    'schemaVersion',
    'contract',
    'packageDefinitions',
    'moduleDefinition',
    'routing',
    'provider',
    'experience',
  ]);
  if (input.schemaVersion !== 1)
    throw new TypeError('Unsupported integration manifest version');
  const contract = record(input.contract);
  keys(contract, ['package', 'version', 'activityApiVersion']);
  if (
    contract.package !== '@cocsi-mg/eevee-learning-module-contracts' ||
    contract.version !== '0.2.0' ||
    contract.activityApiVersion !== 1
  )
    throw new TypeError('Unsupported integration contract');
  const definition = record(input.moduleDefinition);
  keys(definition, [
    'id',
    'label',
    'description',
    'icon',
    'route',
    'healthPath',
    'status',
    'allowedRoles',
  ]);
  activityIdentifier(definition.id);
  text(definition.label, 100);
  text(definition.description, 1000);
  const route =
    definition.id === 'ninetails'
      ? '/ninetails/'
      : `/modules/${definition.id}/`;
  if (
    definition.route !== route ||
    definition.healthPath !== `${route}api/healthz` ||
    definition.status !== 'active' ||
    !MODULE_ICON_IDS.includes(definition.icon)
  )
    throw new TypeError('Invalid integration module metadata');
  strings(definition.allowedRoles, 3);
  if (
    new Set(definition.allowedRoles).size !== definition.allowedRoles.length ||
    definition.allowedRoles.some(
      (role: string) => !['admin', 'professor', 'aluno'].includes(role),
    )
  )
    throw new TypeError('Invalid integration roles');
  const packages = record(input.packageDefinitions);
  if (!Object.keys(packages).length || Object.keys(packages).length > 8)
    throw new TypeError('Package definitions required');
  for (const [role, filename] of Object.entries(packages)) {
    activityIdentifier(role);
    text(filename, 200);
    if (
      typeof filename !== 'string' ||
      !/^(?:\.\.\/)?(?:[a-zA-Z0-9_-]+\/)*package\.json$/.test(filename)
    )
      throw new TypeError('Invalid package definition path');
  }
  const routing = record(input.routing);
  keys(routing, [
    'frontendPort',
    'backendPort',
    'websocketPort',
    'preservePrefix',
  ]);
  if (
    typeof routing.preservePrefix !== 'boolean' ||
    [
      'frontendPort',
      'backendPort',
      ...(routing.websocketPort === undefined ? [] : ['websocketPort']),
    ].some(
      (key) =>
        !Number.isInteger(routing[key]) ||
        routing[key] < 1 ||
        routing[key] > 65535,
    )
  )
    throw new TypeError('Invalid integration routing');
  if (input.provider && input.experience)
    throw new TypeError('Register a provider or an independent experience');
  const experience = input.provider
    ? record(input.provider.experience)
    : input.experience
      ? record(input.experience)
      : undefined;
  if (input.provider) {
    const provider = record(input.provider);
    keys(provider, [
      'id',
      'credentialEnv',
      'schema',
      'publicContentSchema',
      'experience',
    ]);
    activityIdentifier(provider.id);
    if (
      !/^[A-Z][A-Z0-9_]{0,100}$/.test(provider.credentialEnv) ||
      !/^[a-z][a-z0-9.-]*\/v[1-9][0-9]*$/.test(provider.schema)
    )
      throw new TypeError('Invalid provider contract');
    keys(experience!, [
      'id',
      'label',
      'routePrefix',
      'routeTemplate',
      'capabilities',
    ]);
    strings(experience!.capabilities);
  } else if (experience) {
    keys(experience, [
      'id',
      'moduleId',
      'label',
      'credentialEnv',
      'providerIds',
      'authoringProviderIds',
      'defaultForProviders',
      'allowClosedView',
      'routePrefix',
      'routeTemplate',
      'capabilitiesAny',
    ]);
    if (
      experience.moduleId !== definition.id ||
      !/^[A-Z][A-Z0-9_]{0,100}$/.test(experience.credentialEnv)
    )
      throw new TypeError('Invalid experience identity');
    strings(experience.providerIds);
    for (const key of ['authoringProviderIds', 'defaultForProviders'])
      if (experience[key] !== undefined) {
        strings(experience[key]);
        if (
          experience[key].some(
            (id: string) => !experience.providerIds.includes(id),
          )
        )
          throw new TypeError('Invalid experience provider scope');
      }
    if (
      experience.allowClosedView !== undefined &&
      typeof experience.allowClosedView !== 'boolean'
    )
      throw new TypeError('Invalid closed-view policy');
    if (
      !Array.isArray(experience.capabilitiesAny) ||
      !experience.capabilitiesAny.length ||
      experience.capabilitiesAny.length > 16
    )
      throw new TypeError('Capabilities required');
    experience.capabilitiesAny.forEach((list: unknown) => strings(list));
  }
  if (experience) {
    activityIdentifier(experience.id);
    text(experience.label, 100);
    text(experience.routeTemplate, 1000);
    if (
      experience.routePrefix !== route ||
      !experience.routeTemplate.startsWith(route)
    )
      throw new TypeError('Invalid experience route');
    safeActivityHref(
      experience.routeTemplate
        .replaceAll('{providerId}', 'provider')
        .replaceAll('{activityId}', 'activity')
        .replaceAll('{classId}', '1'),
    );
  }
  return JSON.parse(JSON.stringify(input)) as IntegrationManifestV1;
}
