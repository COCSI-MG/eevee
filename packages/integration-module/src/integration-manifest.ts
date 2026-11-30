import { activityIdentifier, safeActivityHref } from './activity';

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
export type IntegrationTaskType = 'project' | 'sql' | 'exercise';

/** The complete definition a module author writes. Deployment belongs to the host. */
export interface IntegrationManifestV1 {
  version: 1;
  id: string;
  label: string;
  description: string;
  icon: ModuleIconId;
  taskType: IntegrationTaskType;
  launch: string;
  /** Read-only path under the module API; defaults to api/healthz. */
  health?: string;
}

export function integrationRoute(id: string): string {
  return `/modules/${activityIdentifier(id)}/`;
}

export function integrationCredentialEnv(id: string): string {
  return `INTEGRATION_MODULE_${activityIdentifier(id).replaceAll('-', '_').toUpperCase()}_SERVICE_CREDENTIAL`;
}

export function integrationHealthPath(
  route: string,
  preservePrefix = true,
  health: string = 'api/healthz',
): string {
  if (
    typeof health !== 'string' ||
    health.length > 1000 ||
    !/^api\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/?$/.test(health)
  )
    throw new TypeError(
      'health must be a relative module API path, for example "api/healthz". Omit it to use that default.',
    );
  return preservePrefix ? `${route}${health}` : `/${health.slice(4)}`;
}

export function integrationLaunchPath(
  manifest: IntegrationManifestV1,
  route = integrationRoute(manifest.id),
): string {
  const template = `${route}${manifest.launch}`;
  safeActivityHref(
    template
      .replaceAll('{activityId}', 'activity')
      .replaceAll('{classId}', '1'),
    route,
  );
  return template;
}

/** Review local metadata only; a manifest never selects or installs executable packages. */
export function parseIntegrationManifest(
  value: unknown,
): IntegrationManifestV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new TypeError('Integration manifest must be a JSON object.');
  const input = value as Record<string, unknown>;
  const fields = [
    'version',
    'id',
    'label',
    'description',
    'icon',
    'taskType',
    'launch',
  ];
  const allowed = [...fields, 'health'];
  const unknown = Object.keys(input).filter((key) => !allowed.includes(key));
  if (unknown.length)
    throw new TypeError(
      `Unknown integration field: ${unknown[0]}. Use only ${allowed.join(', ')}.`,
    );
  for (const key of fields)
    if (!Object.hasOwn(input, key))
      throw new TypeError(`Missing integration field: ${key}.`);
  if (input.version !== 1)
    throw new TypeError('Unsupported integration version; use version: 1.');
  try {
    activityIdentifier(input.id);
  } catch {
    throw new TypeError('id must be a lowercase slug, for example "espeon".');
  }
  for (const [key, max] of [
    ['label', 100],
    ['description', 1000],
    ['launch', 1000],
  ] as const) {
    if (
      typeof input[key] !== 'string' ||
      !input[key].trim() ||
      input[key].length > max ||
      /[\x00-\x1f]/.test(input[key])
    )
      throw new TypeError(
        `${key} must be non-empty text, at most ${max} characters.`,
      );
  }
  if (!MODULE_ICON_IDS.includes(input.icon as ModuleIconId))
    throw new TypeError(`icon must be one of: ${MODULE_ICON_IDS.join(', ')}.`);
  if (!['project', 'sql', 'exercise'].includes(input.taskType as string))
    throw new TypeError(
      'taskType must be "project", "sql" or "exercise".',
    );
  const launch = input.launch as string;
  if (
    /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(launch) ||
    /[\\#\s]/.test(launch) ||
    /%(?:2e|2f|5c)/i.test(launch) ||
    launch.split(/[/?]/).includes('..')
  )
    throw new TypeError(
      'launch must be a relative path inside the module, for example "activity/{activityId}?classId={classId}".',
    );
  if (
    /[{}]/.test(
      launch.replaceAll('{activityId}', '').replaceAll('{classId}', ''),
    )
  )
    throw new TypeError(
      'launch supports only {activityId} and {classId} placeholders.',
    );
  const manifest = { ...input } as unknown as IntegrationManifestV1;
  if (Object.hasOwn(input, 'health')) {
    if (input.health === undefined)
      throw new TypeError(
        'health must be a path when provided; omit it to use api/healthz.',
      );
    integrationHealthPath(integrationRoute(manifest.id), true, manifest.health);
  }
  try {
    integrationLaunchPath(manifest);
  } catch {
    throw new TypeError('launch must stay inside this integration route.');
  }
  return manifest;
}
