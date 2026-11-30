import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from 'src/auth/auth.module';
import { ClassAccessModule } from 'src/auth/class-access.module';
import { AssignmentModule } from 'src/assignment/assignment.module';
import { Attempt } from 'src/attempt/entities/attempt.entity';
import { NinetailsController } from './ninetails.controller';
@Module({ imports: [AuthModule, ClassAccessModule, AssignmentModule, TypeOrmModule.forFeature([Attempt])], controllers: [NinetailsController] })
export class NinetailsModule {}
