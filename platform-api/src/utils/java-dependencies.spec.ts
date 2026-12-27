import { mergeDependenciesForWorker } from './dependencies';
import { SchedulingWorkerPreparationService } from '../scheduling/scheduling-worker-preparation.service';
import { WorkerPayloadBuilderService } from '../scheduling/worker-payload-builder.service';
import { WorkerType } from '../worker/enum/worker-type.enum';
import { TemplateResourceService } from '../template/template-resource.service';
import { Assignment } from '../assignment/entities/assignment.entity';

describe('Java dependencies through scheduling', () => {
  it('preserves Maven coordinates and gives the first version precedence', () => {
    expect(
      mergeDependenciesForWorker(
        WorkerType.JAVA_DEFAULT,
        ['org.example:lib:1.0'],
        ['org.example:lib:2.0', 'org.other:helper:3.0'],
      ),
    ).toEqual(['org.example:lib:1.0', 'org.other:helper:3.0']);
    for (const value of ['-f=other.xml', 'group:artifact:1; id', 'lodash']) {
      expect(() =>
        mergeDependenciesForWorker(WorkerType.JAVA_DEFAULT, [value]),
      ).toThrow();
    }
  });

  it('keeps existing npm validation for other workers', () => {
    expect(
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        '@nestjs/core@11',
        'lodash',
      ]),
    ).toEqual(['@nestjs/core@11', 'lodash']);
    expect(() =>
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        'org.example:lib:1.0',
      ]),
    ).toThrow();
  });

  it('combines activity and template dependencies without rewriting Java content', async () => {
    const builder = new WorkerPayloadBuilderService({
      workerSnapshots: jest.fn().mockResolvedValue([]),
    } as unknown as TemplateResourceService);
    const service = new SchedulingWorkerPreparationService(builder);
    const content =
      'import org.junit.jupiter.api.Test;\n// from "./App" stays unchanged\nclass AppTest {}';
    const data = await service.prepare({
      assignment: {
        id: 1,
        workerType: WorkerType.JAVA_DEFAULT,
        dependencies: 'org.example:lib:1.0',
        assignmentParams: [],
        assignmentTemplates: [
          {
            template: {
              id: 7,
              content,
              templateParams: [],
              dependencies: ['org.other:helper:2.0'],
            },
          },
        ],
      } as unknown as Assignment,
      baseWorkerData: { files: { 'src/App.java': 'class App {}' } },
    });
    expect(data.dependencies).toEqual([
      'org.example:lib:1.0',
      'org.other:helper:2.0',
    ]);
    expect(data.testFilesContent).toEqual([content]);
  });
});
