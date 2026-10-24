import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../../shared/auth/decorators.js';
import { InstitutionRole } from '../../../shared/auth/roles.js';
import { mapPage } from '../../../shared/pagination/cursor-page.js';
import { CoursesService } from './courses.service.js';
import {
  CreateCourseDto,
  ListCoursesQuery,
  SetInstructorsDto,
  UpdateCourseDto,
} from './dto/course.dto.js';
import { CoursePageResponse, CourseResponse } from './dto/course.response.js';

const { INSTITUTION_ADMIN, INSTRUCTOR } = InstitutionRole;

@ApiTags('Courses')
@ApiBearerAuth()
@Controller('courses')
export class CoursesController {
  constructor(private readonly courses: CoursesService) {}

  /** Admins see every course; instructors see the courses assigned to them. */
  @Get()
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async list(@Query() query: ListCoursesQuery): Promise<CoursePageResponse> {
    return mapPage(await this.courses.list(query), CourseResponse.from);
  }

  @Get(':id')
  @Roles(INSTITUTION_ADMIN, INSTRUCTOR)
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<CourseResponse> {
    return CourseResponse.from(await this.courses.get(id));
  }

  @Post()
  @Roles(INSTITUTION_ADMIN)
  async create(@Body() dto: CreateCourseDto): Promise<CourseResponse> {
    return CourseResponse.from(await this.courses.create(dto));
  }

  @Patch(':id')
  @Roles(INSTITUTION_ADMIN)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
  ): Promise<CourseResponse> {
    return CourseResponse.from(await this.courses.update(id, dto));
  }

  /** Archives the course; its sessions and records are kept. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(INSTITUTION_ADMIN)
  async archive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.courses.archive(id);
  }

  @Put(':id/instructors')
  @Roles(INSTITUTION_ADMIN)
  async setInstructors(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetInstructorsDto,
  ): Promise<CourseResponse> {
    return CourseResponse.from(
      await this.courses.setInstructors(id, dto.userIds),
    );
  }
}
