import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { COMMAND_QUEUE } from "@cocsi-mg/eevee-platform-runtime";
import { PlatformExecutionService } from "./platform-execution.service";
@Processor(COMMAND_QUEUE, { concurrency: 5 })
export class PlatformExecutionProcessor extends WorkerHost {
  constructor(private readonly platform: PlatformExecutionService) {
    super();
  }
  process(job: Job) {
    return this.platform.dispatch(job.data);
  }
}
