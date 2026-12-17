import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { COMMAND_QUEUE } from "@cocsi-mg/eevee-platform-runtime";
import { WorkerModule } from "../worker/worker.module";
import { PlatformExecutionService } from "./platform-execution.service";
import { PlatformExecutionProcessor } from "./platform-execution.processor";
@Module({
  imports: [WorkerModule, BullModule.registerQueue({ name: COMMAND_QUEUE })],
  providers: [PlatformExecutionService, PlatformExecutionProcessor],
  exports: [PlatformExecutionService],
})
export class PlatformExecutionModule {}
