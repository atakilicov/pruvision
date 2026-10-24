import type { CourseView } from '../courses.service.js';

export class InstructorRefResponse {
  userId: string;
  fullName: string;
}

export class CourseResponse {
  id: string;
  termId: string;
  code: string;
  title: string;
  department: string | null;
  instructors: InstructorRefResponse[];
  createdAt: Date;
  updatedAt: Date;

  static from({ course, instructors }: CourseView): CourseResponse {
    return {
      id: course.id,
      termId: course.termId,
      code: course.code,
      title: course.title,
      department: course.department,
      instructors,
      createdAt: course.createdAt,
      updatedAt: course.updatedAt,
    };
  }
}

export class CoursePageResponse {
  items: CourseResponse[];
  nextCursor: string | null;
}
