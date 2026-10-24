import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../shared/auth/decorators.js';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** The process is running. */
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** The process can serve requests (database reachable). */
  @Get('ready')
  async ready(): Promise<{ status: 'ok' }> {
    if (!(await this.health.isDatabaseReachable())) {
      throw new ServiceUnavailableException({
        code: 'NOT_READY',
        message: 'Database is not reachable',
      });
    }
    return { status: 'ok' };
  }
}
