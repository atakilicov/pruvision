import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MeResponse } from './dto/me.response.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { MeService } from './me.service.js';

@ApiTags('Me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  async get(): Promise<MeResponse> {
    return MeResponse.from(await this.me.get());
  }

  @Patch()
  async update(@Body() dto: UpdateMeDto): Promise<MeResponse> {
    return MeResponse.from(await this.me.update(dto));
  }
}
