import { ForbiddenException } from '@nestjs/common';
import {
  assertClassActivityModule,
  classActivityModules,
} from './class-activity-modules';
describe('Discipline module selection', () => {
  it('defaults old unspecified disciplines to EEVEE while preserving an explicit empty selection', () => {
    expect(classActivityModules({})).toEqual(['eevee']);
    expect(classActivityModules({ activityModules: [] })).toEqual([]);
  });
  it('does not imply EEVEE is enabled when a discipline uses Ninetails', () => {
    const course = { activityModules: ['ninetails'] };
    expect(() => assertClassActivityModule(course, 'ninetails')).not.toThrow();
    expect(() => assertClassActivityModule(course, 'eevee')).toThrow(
      ForbiddenException,
    );
  });
});
