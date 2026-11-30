import { mergeDependenciesForWorker } from './dependencies';
import { SchedulingWorkerPreparationService } from '../scheduling/scheduling-worker-preparation.service';
import { WorkerPayloadBuilderService } from '../scheduling/worker-payload-builder.service';
import { WorkerType } from '../worker/enum/worker-type.enum';
import { TemplateResourceService } from '../template/template-resource.service';
import { Assignment } from '../assignment/entities/assignment.entity';

describe('Go module dependencies', () => {
  it('merges Go module paths with first version taking precedence', () => {
    expect(
      mergeDependenciesForWorker(
        WorkerType.GO_DEFAULT,
        ['example.com/pkg/v2@v2.1.0'],
        ['example.com/pkg/v2@v2.0.0', 'example.com/other@v1.0.0'],
      ),
    ).toEqual(['example.com/pkg/v2@v2.1.0', 'example.com/other@v1.0.0']);
    expect(() =>
      mergeDependenciesForWorker(WorkerType.GO_DEFAULT, ['-C=/tmp']),
    ).toThrow();
    expect(() =>
      mergeDependenciesForWorker(WorkerType.GO_DEFAULT, ['pkg; echo injected']),
    ).toThrow();
  });

  it('keeps existing npm dependency validation for other workers', () => {
    expect(
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        '@nestjs/core@11',
        'lodash',
      ]),
    ).toEqual(['@nestjs/core@11', 'lodash']);
    expect(() =>
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        'example.com/pkg@v1.0.0',
      ]),
    ).toThrow();
  });

  it('preserves assignment and template module requirements through scheduling', async () => {
    const resources = { workerSnapshots: jest.fn().mockResolvedValue([]) };
    const builder = new WorkerPayloadBuilderService(
      resources as unknown as TemplateResourceService,
    );
    const service = new SchedulingWorkerPreparationService(builder);
    const content =
      'package main\nimport "testing"\n// from "./app" stays untouched';
    const data = await service.prepare({
      assignment: {
        id: 1,
        workerType: WorkerType.GO_DEFAULT,
        dependencies: 'example.com/pkg@v1.0.0',
        assignmentParams: [],
        assignmentTemplates: [
          {
            template: {
              id: 7,
              content,
              templateParams: [],
              dependencies: ['example.com/other@v2.0.0'],
            },
          },
        ],
      } as unknown as Assignment,
      baseWorkerData: { files: { 'src/app.go': 'package main' } },
    });
    expect(data.dependencies).toEqual([
      'example.com/pkg@v1.0.0',
      'example.com/other@v2.0.0',
    ]);
    expect(data.testFilesContent).toEqual([content]);
  });
});
