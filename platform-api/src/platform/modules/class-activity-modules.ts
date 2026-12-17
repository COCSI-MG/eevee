import { ForbiddenException } from '@nestjs/common';

export function classActivityModules(value?: {
  activityModules?: string[];
}): string[] {
  return value?.activityModules ?? ['eevee'];
}

export function assertClassActivityModule(
  value: { activityModules?: string[] },
  moduleId: string,
): void {
  if (!classActivityModules(value).includes(moduleId))
    throw new ForbiddenException(
      'Este módulo não está habilitado nesta disciplina.',
    );
}
