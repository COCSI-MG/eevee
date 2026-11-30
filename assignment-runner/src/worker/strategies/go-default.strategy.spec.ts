import { GoDefaultStrategy } from './go-default.strategy';
import { WorkerService } from '../worker.service';
import { WorkerType } from '../enum/worker-type.enum';
import { KubernetesService } from '../../kubernetes/kubernetes.service';

describe('GoDefaultStrategy', () => {
  const strategy = new GoDefaultStrategy();

  it('uses Go test filenames and preserves source and trusted test contents', () => {
    const payload = strategy.buildWorkerPayload(
      {
        applicationFileContent: 'package main',
        files: { 'helper/helper.go': 'package helper' },
        testFilesContent: ['package main\nimport "testing"'],
      },
      [],
    );
    expect(payload.files).toEqual({
      'app.go': 'package main',
      'helper/helper.go': 'package helper',
    });
    expect(payload.testFiles).toEqual({
      'eevee_validation_0_test.go': 'package main\nimport "testing"',
    });
    expect(strategy.buildExecutionJobCommand({})).toEqual([
      '/usr/local/bin/eevee-go',
      '-mode',
      'test',
    ]);
    expect(
      strategy.buildExecutionJobCommand({ executionMode: 'adhoc' }),
    ).toEqual(['/usr/local/bin/eevee-go', '-mode', 'run']);
  });

  it('passes dependencies as individual arguments and rejects flags or shell code', () => {
    expect(
      strategy.buildExecutionJobCommand({
        dependencies: ['example.com/pkg@v1.2.3'],
      }),
    ).toContain('example.com/pkg@v1.2.3');
    for (const dependency of [
      '-modfile=other',
      'pkg; echo injected',
      '$(id)',
    ]) {
      expect(() =>
        strategy.buildExecutionJobCommand({ dependencies: [dependency] }),
      ).toThrow('Invalid Go module');
    }
  });

  it.each([
    ['Tests: 2 passed, 2 total\nFailed: 0\n', 2, 0],
    ['Tests: 1 passed, 2 total\nFailed: 1\n', 1, 1],
    ['syntax error\nTests: 0 passed, 1 total\nFailed: 1\n', 0, 1],
    ['no summary (container failed)', 0, 1],
    [
      'Tests: 100 passed, 100 total\nFailed: 0\nTests: 0 passed, 1 total\nFailed: 1\n',
      0,
      1,
    ],
  ])('parses the final summary from %s', (log, passes, failures) => {
    expect(strategy.processLogResult(log)).toEqual({
      passes,
      failures,
      completeTrace: log,
    });
  });

  it('dispatches Go through the bootstrap job with separate source and test mounts', async () => {
    const kubernetes = {
      checkIfJobExists: jest.fn().mockResolvedValue(false),
      createAndWaitForJobCompletion: jest.fn().mockResolvedValue({
        message: 'Tests: 1 passed, 1 total\nFailed: 0\n',
      }),
    };
    const service = new WorkerService(
      kubernetes as unknown as KubernetesService,
    );
    const result = await service.createWorkerWithInitContainer(
      'go-example',
      WorkerType.GO_DEFAULT,
      {
        files: { 'src/app.go': 'package main' },
        testFilesContent: ['package main'],
      },
    );
    expect(result.passes).toBe(1);
    const [name, image, command, options] =
      kubernetes.createAndWaitForJobCompletion.mock.calls[0];
    expect(name).toBe('go-example');
    expect(image).toContain('worker-go-default-img');
    expect(command).toEqual(['/usr/local/bin/eevee-go', '-mode', 'test']);
    expect(options.sharedEmptyDir.mounts).toEqual([
      { mountPath: '/app/src', subPath: 'src' },
      { mountPath: '/app/test', subPath: 'test' },
    ]);
    const definition = JSON.parse(
      Buffer.from(options.initContainers[0].env[0].value, 'base64').toString(),
    );
    expect(definition.testFiles).toEqual({
      'eevee_validation_0_test.go': 'package main',
    });
  });
});
