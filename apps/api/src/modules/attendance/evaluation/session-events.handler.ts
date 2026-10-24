import { Injectable, OnModuleInit } from '@nestjs/common';
import { Outbox } from '../../../shared/outbox/outbox.js';
import {
  SESSION_ENDED,
  SESSION_STARTED,
  type SessionEndedEvent,
  type SessionStartedEvent,
} from '../../scheduling/index.js';
import { EvaluationService } from './evaluation.service.js';

/** Reacts to scheduling events delivered by the outbox relay. */
@Injectable()
export class SessionEventsHandler implements OnModuleInit {
  constructor(
    private readonly outbox: Outbox,
    private readonly evaluation: EvaluationService,
  ) {}

  onModuleInit(): void {
    this.outbox.subscribe<SessionStartedEvent>(
      SESSION_STARTED,
      async ({ institutionId, payload }) => {
        await this.evaluation.createRecords(
          institutionId!,
          payload.sessionId,
          payload.courseId,
        );
      },
    );
    this.outbox.subscribe<SessionEndedEvent>(
      SESSION_ENDED,
      async ({ institutionId, payload }) => {
        await this.evaluation.evaluateSession(
          institutionId!,
          payload.sessionId,
        );
      },
    );
  }
}
