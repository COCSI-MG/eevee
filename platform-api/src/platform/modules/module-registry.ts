import { UserRole } from 'src/user/user-role';
import {
  MODULE_ICON_IDS,
  integrationHealthPath,
  type ModuleIconId,
  type IntegrationTaskType,
} from '@cocsi-mg/eevee-integration-module';

export type PlatformModuleStatus = 'active' | 'planned';

export interface PlatformModuleDefinition {
  id: string;
  label: string;
  description: string;
  route: string;
  healthPath: string;
  /** Server-only address resolved by integration registration; never sent to the browser. */
  healthEndpoint?: string;
  status: PlatformModuleStatus;
  allowedRoles: readonly UserRole[];
  icon?: ModuleIconId;
  taskType?: IntegrationTaskType;
}

function validHealthPath(module: PlatformModuleDefinition): boolean {
  if (
    typeof module.healthPath !== 'string' ||
    !module.healthPath.startsWith(module.route)
  )
    return false;
  try {
    return (
      integrationHealthPath(
        module.route,
        true,
        module.healthPath.slice(module.route.length),
      ) === module.healthPath
    );
  } catch {
    return false;
  }
}

/**
 * The platform owns this registry. Modules are reviewed deployment units, not
 * browser-installed plugins: a route must be explicitly registered here and
 * enabled by configuration before the shell advertises or issues a session to
 * it.
 */
export const PLATFORM_MODULES: readonly PlatformModuleDefinition[] = [
  {
    id: 'ninetails',
    label: 'Ninetails',
    icon: 'terminal',
    taskType: 'project',
    description:
      'Ambiente de desenvolvimento com terminal, depuração e projetos persistentes.',
    route: '/ninetails/',
    healthPath: '/ninetails/api/healthz',
    status: 'active',
    allowedRoles: [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT],
  },
  {
    id: 'espeon',
    label: 'ESPEON',
    icon: 'database',
    taskType: 'sql',
    description: 'Laboratório ESPEON para exercícios e exploração SQL.',
    route: '/modules/espeon/',
    healthPath: '/modules/espeon/api/healthz',
    status: 'active',
    allowedRoles: [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT],
  },
  {
    id: 'sql-practice',
    label: 'Práticas SQL',
    description:
      'Migração planejada das práticas SQL nativas para um módulo próprio.',
    route: '/modules/sql-practice/',
    healthPath: '/modules/sql-practice/api/healthz',
    status: 'planned',
    allowedRoles: [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT],
  },
  {
    id: 'architecture-forms',
    label: 'Arquitetura e questionários',
    description:
      'Migração planejada das práticas e questionários de arquitetura.',
    route: '/modules/architecture-forms/',
    healthPath: '/modules/architecture-forms/api/healthz',
    status: 'planned',
    allowedRoles: [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT],
  },
];

export function platformModuleCookiePath(moduleId: string): string {
  const definition = PLATFORM_MODULES.find((module) => module.id === moduleId);
  return definition?.route ?? `/modules/${moduleId}/`;
}

export function moduleCookieName(moduleId: string): string {
  return `eevee_module_${moduleId}`;
}

function enabledIds(rawValue?: string): ReadonlySet<string> {
  return new Set(
    (rawValue ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function findEnabledPlatformModule(
  id: string,
  rawEnabledModules?: string,
  rawDefinitions?: string,
): PlatformModuleDefinition | undefined {
  const enabled = enabledIds(rawEnabledModules);
  return platformModuleDefinitions(rawDefinitions).find(
    (module) =>
      module.id === id && module.status === 'active' && enabled.has(module.id),
  );
}

export function visiblePlatformModules(
  role: UserRole,
  rawEnabledModules?: string,
  rawDefinitions?: string,
): PlatformModuleDefinition[] {
  const enabled = enabledIds(rawEnabledModules);
  return platformModuleDefinitions(rawDefinitions).filter(
    (module) =>
      module.status === 'active' &&
      enabled.has(module.id) &&
      module.allowedRoles.includes(role),
  );
}

/** Reviewed deployment metadata, never supplied by a browser or remote task. */
export function platformModuleDefinitions(
  raw?: string,
): readonly PlatformModuleDefinition[] {
  const extra: unknown = JSON.parse(raw || '[]');
  if (!Array.isArray(extra) || extra.length > 16)
    throw new Error('Invalid platform module definitions');
  const ids = new Set<string>();
  const modules = [...PLATFORM_MODULES];
  for (const value of extra) {
    if (!value || typeof value !== 'object')
      throw new Error('Invalid module definition');
    const m = value as PlatformModuleDefinition;
    if (
      !/^[a-z][a-z0-9-]{0,62}$/.test(m.id) ||
      ids.has(m.id) ||
      m.route !==
        (m.id === 'ninetails' ? '/ninetails/' : `/modules/${m.id}/`) ||
      !validHealthPath(m) ||
      (m.healthEndpoint !== undefined &&
        (typeof m.healthEndpoint !== 'string' ||
          m.healthEndpoint.length > 2048 ||
          !/^https?:\/\/[^\s]+$/.test(m.healthEndpoint))) ||
      m.status !== 'active' ||
      typeof m.label !== 'string' ||
      m.label.length > 100 ||
      typeof m.description !== 'string' ||
      m.description.length > 1000 ||
      (m.icon !== undefined && !MODULE_ICON_IDS.includes(m.icon)) ||
      (m.taskType !== undefined && !['project', 'sql', 'exercise'].includes(m.taskType)) ||
      !Array.isArray(m.allowedRoles) ||
      !m.allowedRoles.length ||
      !m.allowedRoles.every((role) => Object.values(UserRole).includes(role))
    )
      throw new Error('Invalid module definition');
    ids.add(m.id);
    const existing = modules.findIndex((module) => module.id === m.id);
    if (existing >= 0) {
      const builtin = modules[existing]!;
      if (
        builtin.status !== 'active' ||
        builtin.route !== m.route ||
        m.allowedRoles.length !== builtin.allowedRoles.length ||
        !m.allowedRoles.every((role) => builtin.allowedRoles.includes(role))
      )
        throw new Error('Built-in module security fields cannot be overridden');
      modules[existing] = {
        ...m,
        icon: m.icon ?? builtin.icon ?? 'puzzle',
        allowedRoles: [...builtin.allowedRoles],
      };
    } else
      modules.push({
        ...m,
        icon: m.icon ?? 'puzzle',
        allowedRoles: [...m.allowedRoles],
      });
  }
  return modules;
}
