import { CreateWorkerDto } from '../dto/create-worker.dto';
import { WorkerType } from '../enum/worker-type.enum';
import { WORKER_IMAGE_NAMES, WORKER_JOB_PREFIX } from '../worker.constants';
import { WorkerJobPayload } from '../worker-job-payload.type';
import { BootstrapInitContainerStrategy } from './bootstrap-init-container.strategy';
import {
  asShellCommand,
  buildWriteFileCommand,
  normalizeTestFiles,
} from './worker-strategy-helpers';
import { WorkerResponse } from '../worker.interfaces';

export class GoDefaultStrategy extends BootstrapInitContainerStrategy {
  readonly workerType = WorkerType.GO_DEFAULT;
  readonly workerConfig = {
    jobPrefix: WORKER_JOB_PREFIX[WorkerType.GO_DEFAULT],
    imageName: WORKER_IMAGE_NAMES[WorkerType.GO_DEFAULT],
    srcPath: '/app/src',
    testPath: '/app/test',
  };

  buildExecutionJobCommand(data: CreateWorkerDto): string[] {
    const dependencies = data.dependencies ?? [];
    for (const dependency of dependencies) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9./@+~_-]*$/.test(dependency)) {
        throw new Error(`Invalid Go module dependency: ${dependency}`);
      }
    }
    return [
      '/usr/local/bin/eevee-go',
      '-mode',
      data.executionMode === 'adhoc' ? 'run' : 'test',
      ...dependencies.flatMap((dependency) => ['-dependency', dependency]),
    ];
  }

  buildWorkerPayload(
    data: CreateWorkerDto,
    dependencies: string[],
  ): WorkerJobPayload {
    const files = { ...(data.files ?? {}) };
    if (data.applicationFileContent !== undefined)
      files['app.go'] = data.applicationFileContent;
    const testFiles = Object.fromEntries(
      normalizeTestFiles(data.testFilesContent ?? [], data.testFiles).map(
        (file, index) => [`eevee_validation_${index}_test.go`, file.content],
      ),
    );
    return {
      files: Object.keys(files).length ? files : null,
      testFiles,
      dependencies,
      srcPath: this.workerConfig.srcPath,
      testPath: this.workerConfig.testPath,
    };
  }

  processLogResult(log: string): WorkerResponse {
    // Only the final complete summary counts; compiler/timeout failures must
    // never become a successful 0/0 result when no test has finished.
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
      // Legacy inline flow only supports root Go files. Snapshot executions
      // use the bootstrap and retain their full directory structure.
      if (!/^[a-zA-Z0-9_-]+\.go$/.test(name))
        throw new Error('Use the bootstrap flow for Go workspaces');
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
