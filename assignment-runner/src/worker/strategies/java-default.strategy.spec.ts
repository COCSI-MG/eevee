import { JavaDefaultStrategy } from './java-default.strategy';
import { WorkerService } from '../worker.service';
import { WorkerType } from '../enum/worker-type.enum';
import { KubernetesService } from '../../kubernetes/kubernetes.service';

describe('JavaDefaultStrategy', () => {
  const strategy = new JavaDefaultStrategy();

  it('preserves public template classes and names the application App.java', () => {
    const data = strategy.buildWorkerPayload(
      {
        applicationFileContent: 'public class App {}',
        files: { 'school/Helper.java': 'package school; class Helper {}' },
        testFilesContent: ['public class AppTest {}'],
      },
      [],
    );
    expect(data.files).toEqual({
      'App.java': 'public class App {}',
      'school/Helper.java': 'package school; class Helper {}',
    });
    expect(data.testFiles).toEqual({
      '0-template.java': 'public class AppTest {}',
    });
    expect(strategy.buildExecutionJobCommand({})).toEqual([
      'python3',
      '-u',
      '/opt/eevee/trigger.py',
      '--mode',
      'test',
    ]);
    expect(
      strategy.buildExecutionJobCommand({ executionMode: 'adhoc' }),
    ).toContain('run');
  });

  it('passes Maven coordinates as separate arguments and rejects options and shell text', () => {
    expect(
      strategy
        .buildExecutionJobCommand({
          dependencies: ['org.example:library:1.0.0'],
        })
        .slice(-2),
    ).toEqual(['--dependency', 'org.example:library:1.0.0']);
    for (const value of [
      '-f=other.xml',
      'group:artifact:1; id',
      'group:artifact:$(id)',
    ]) {
      expect(() =>
        strategy.buildExecutionJobCommand({ dependencies: [value] }),
      ).toThrow('Invalid Maven coordinate');
    }
  });

  it.each([
    ['Tests: 2 passed, 2 total\nFailed: 0\n', 2, 0],
    ['Tests: 1 passed, 2 total\nFailed: 1\n', 1, 1],
    ['compile error\nTests: 0 passed, 1 total\nFailed: 1\n', 0, 1],
    ['container interrupted without summary', 0, 1],
    [
      'Tests: 99 passed, 99 total\nFailed: 0\nTests: 0 passed, 1 total\nFailed: 1\n',
      0,
      1,
    ],
  ])('uses the final complete grading summary: %s', (log, passes, failures) => {
    expect(strategy.processLogResult(log)).toEqual({
      passes,
      failures,
      completeTrace: log,
    });
  });

  it('dispatches Java with the shared bootstrap and separate source/test mounts', async () => {
    const kubernetes = {
      checkIfJobExists: jest.fn().mockResolvedValue(false),
      createAndWaitForJobCompletion: jest
        .fn()
        .mockResolvedValue({
          message: 'Tests: 1 passed, 1 total\nFailed: 0\n',
        }),
    };
    const service = new WorkerService(
      kubernetes as unknown as KubernetesService,
    );
    expect(
      (
        await service.createWorkerWithInitContainer(
          'java-example',
          WorkerType.JAVA_DEFAULT,
          {
            files: { 'src/App.java': 'class App {}' },
            testFilesContent: ['class AppTest {}'],
          },
        )
      ).passes,
    ).toBe(1);
    const [name, image, command, options] =
      kubernetes.createAndWaitForJobCompletion.mock.calls[0];
    expect(name).toBe('java-example');
    expect(image).toContain('worker-java-default-img');
    expect(command).toEqual([
      'python3',
      '-u',
      '/opt/eevee/trigger.py',
      '--mode',
      'test',
    ]);
    expect(options.sharedEmptyDir.mounts).toEqual([
      { mountPath: '/app/src', subPath: 'src' },
      { mountPath: '/app/test', subPath: 'test' },
    ]);
    const definition = JSON.parse(
      Buffer.from(options.initContainers[0].env[0].value, 'base64').toString(),
    );
    expect(definition.testFiles).toEqual({
      '0-template.java': 'class AppTest {}',
    });
  });
});
