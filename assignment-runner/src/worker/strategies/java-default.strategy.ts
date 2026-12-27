import { CreateWorkerDto } from '../dto/create-worker.dto';
import { WorkerType } from '../enum/worker-type.enum';
import { WORKER_IMAGE_NAMES, WORKER_JOB_PREFIX } from '../worker.constants';
import { WorkerJobPayload } from '../worker-job-payload.type';
import { WorkerResponse } from '../worker.interfaces';
import { BootstrapInitContainerStrategy } from './bootstrap-init-container.strategy';
import {
  asShellCommand,
  buildWorkerPayload,
  buildWriteFileCommand,
} from './worker-strategy-helpers';

export class JavaDefaultStrategy extends BootstrapInitContainerStrategy {
  readonly workerType = WorkerType.JAVA_DEFAULT;
  readonly workerConfig = {
    jobPrefix: WORKER_JOB_PREFIX[WorkerType.JAVA_DEFAULT],
    imageName: WORKER_IMAGE_NAMES[WorkerType.JAVA_DEFAULT],
    srcPath: '/app/src',
    testPath: '/app/test',
  };

  buildExecutionJobCommand(data: CreateWorkerDto): string[] {
    const dependencies = data.dependencies ?? [];
    for (const coordinate of dependencies) {
      if (
        !/^[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.+-]*$/.test(
          coordinate,
        )
      ) {
        throw new Error(`Invalid Maven coordinate: ${coordinate}`);
      }
    }
    return [
      'python3',
      '-u',
      '/opt/eevee/trigger.py',
      '--mode',
      data.executionMode === 'adhoc' ? 'run' : 'test',
      ...dependencies.flatMap((coordinate) => ['--dependency', coordinate]),
    ];
  }

  buildWorkerPayload(
    data: CreateWorkerDto,
    dependencies: string[],
  ): WorkerJobPayload {
    const files = { ...(data.files ?? {}) };
    if (data.applicationFileContent !== undefined)
      files['App.java'] = data.applicationFileContent;
    return buildWorkerPayload({
      files: Object.keys(files).length ? files : null,
      testFilesContent: data.testFilesContent,
      testFiles: data.testFiles,
      dependencies,
      srcPath: this.workerConfig.srcPath,
      testPath: this.workerConfig.testPath,
      testFileSuffix: 'java',
    });
  }

  processLogResult(log: string): WorkerResponse {
    const summary = log
      .trimEnd()
      .match(/Tests: (\d+) passed, (\d+) total\nFailed: (\d+)$/);
    if (!summary) return { passes: 0, failures: 1, completeTrace: log };
    return {
      passes: Number(summary[1]),
      failures: Number(summary[3]),
      completeTrace: log,
    };
  }

  buildJobCommand(data: CreateWorkerDto, dependencies: string[]): string[] {
    const payload = this.buildWorkerPayload(data, dependencies);
    const commands = ['mkdir -p /app/src /app/test'];
    for (const [name, content] of Object.entries(payload.files ?? {})) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*\.java$/.test(name))
        throw new Error('Use bootstrap for Java workspaces');
      commands.push(buildWriteFileCommand(content, `/app/src/${name}`));
    }
    for (const [name, content] of Object.entries(payload.testFiles ?? {})) {
      commands.push(buildWriteFileCommand(content, `/app/test/${name}`));
    }
    commands.push(
      this.buildExecutionJobCommand({ ...data, dependencies }).join(' '),
    );
    return asShellCommand(commands);
  }
}
