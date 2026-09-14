import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Actor, CurrentUser, Roles } from '../auth/auth.guard';
import { idPipe, pageQuery, PageQuery, QueryContract } from '../common/validation';
import { AnalyticsService } from './analytics.service';
import { CourseAnalyticsService, studentEngagementQuery, StudentEngagementQuery } from './course-analytics.service';

@ApiTags('Engagement analytics') @ApiBearerAuth() @Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService, private readonly courses: CourseAnalyticsService) {}
  @ResponseContract(Read.PersonalAnalyticsRead, 200)
  @Get('analytics/me') personal(@CurrentUser() user: Actor) { return this.analytics.personal(user); }
  @ResponseContract(Read.LecturerAnalyticsRead, 200)
  @Get('analytics/lecturer') @Roles('lecturer') lecturer(@CurrentUser() user: Actor) { return this.analytics.engagement(user, false); }
  @ResponseContract(Read.AdminAnalyticsRead, 200)
  @Get('analytics/admin') @Roles('admin') admin(@CurrentUser() user: Actor) { return this.analytics.engagement(user, true); }
  @ResponseContract(Extra.CourseMetrics, 200)
  @Get('courses/:course_id/analytics') metrics(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number) { return this.courses.metrics(user, id); }
  @ResponseContract(Read.Page_ResourceEngagementRead_, 200)
  @Get('courses/:course_id/analytics/resources') resources(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number,
    @QueryContract(pageQuery) query: PageQuery) { return this.courses.resources(user, id, query); }
  @ResponseContract(Read.Page_StudentEngagementRead_, 200)
  @Get('courses/:course_id/resources/:resource_id/engagement') students(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number,
    @Param('resource_id', idPipe) resource: number, @QueryContract(studentEngagementQuery) query: StudentEngagementQuery) { return this.courses.students(user, id, resource, query); }
}
