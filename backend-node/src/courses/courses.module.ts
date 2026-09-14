import * as Extra from '../contracts/supplemental-models';
import { ResponseContract } from '../common/response-contract';
import * as Read from '../contracts/read-models';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Actor, CurrentUser } from '../auth/auth.guard';
import { BodyContract, idPipe, pageQuery, PageQuery, SchemaPipe, QueryContract } from '../common/validation';
import { RateLimit } from '../common/rate-limit';
import { ResourcesModule } from '../resources/resources.module';
import { DiscussionService } from '../discussions/discussion.service';
import { DiscussionsController } from '../discussions/discussions.controller';
import { questionQuery, QuestionQuery } from '../discussions/discussion.schemas';
import { AnalyticsController } from '../analytics/analytics.controller';
import { AnalyticsService } from '../analytics/analytics.service';
import { CourseAnalyticsService } from '../analytics/course-analytics.service';
import { CourseRepository } from './course.repository';
import { CourseService } from './course.service';
import { ScheduleService } from './schedule.service';
import { AnnouncementService, announcementInput, AnnouncementInput } from './announcement.service';
import { overrideInput, OverrideInput, scheduleInput, ScheduleInput, scheduleQuery, upcomingQuery } from './schedule.schemas';
import { assignmentInput, courseInput, CourseInput, courseQuery, CourseQuery, courseUpdate, CourseUpdate, enrollmentInput, joinInput, rosterQuery, RosterQuery, studentInput, termInput, TermInput } from './course.schemas';

@ApiTags('Courses and academic terms') @ApiBearerAuth()
@Controller()
class CoursesController {
  constructor(private readonly repository: CourseRepository, private readonly service: CourseService, private readonly schedules: ScheduleService, private readonly announcements: AnnouncementService, private readonly discussions: DiscussionService, private readonly analytics: CourseAnalyticsService) {}
  @ResponseContract(Read.Page_TermRead_, 200)
  @Get('academic-terms')
  terms(@QueryContract(pageQuery) query: PageQuery) { return this.repository.terms(query); }
  @ResponseContract(Read.TermRead, 201)
  @Post('academic-terms') @BodyContract(termInput)
  createTerm(@CurrentUser() user: Actor, @Body(new SchemaPipe(termInput)) data: TermInput) { return this.service.saveTerm(user, data); }
  @ResponseContract(Read.TermRead, 200)
  @Put('academic-terms/:term_id') @BodyContract(termInput)
  updateTerm(@CurrentUser() user: Actor, @Param('term_id', idPipe) id: number, @Body(new SchemaPipe(termInput)) data: TermInput) { return this.service.saveTerm(user, data, id); }
  @ResponseContract(Read.Page_CourseRead_, 200)
  @Get('courses')
  list(@CurrentUser() user: Actor, @QueryContract(courseQuery) query: CourseQuery) { return this.repository.list(user, query); }
  @ResponseContract(Read.CourseRead, 201)
  @Post('courses') @BodyContract(courseInput)
  create(@CurrentUser() user: Actor, @Body(new SchemaPipe(courseInput)) data: CourseInput) { return this.service.create(user, data); }
  @ResponseContract(Extra.CourseJoin, 200)
  @Post('courses/join') @HttpCode(200) @RateLimit('join') @BodyContract(joinInput)
  join(@CurrentUser() user: Actor, @Body(new SchemaPipe(joinInput)) data: z.infer<typeof joinInput>) { return this.service.join(user, data.join_code); }
  @ResponseContract(Read.SessionRead.array(), 200)
  @Get('courses/upcoming')
  upcoming(@CurrentUser() user: Actor, @QueryContract(upcomingQuery) query: z.infer<typeof upcomingQuery>) { return this.schedules.upcoming(user, query); }
  @ResponseContract(Read.Page_AnnouncementRead_, 200)
  @Get('courses/announcements')
  announcementFeed(@CurrentUser() user: Actor, @QueryContract(pageQuery) query: PageQuery) { return this.announcements.list(user, query); }
  @ResponseContract(Read.Page_QuestionRead_, 200)
  @Get('courses/attention')
  attention(@CurrentUser() user: Actor, @QueryContract(questionQuery) query: QuestionQuery) { return this.discussions.questions(user, query, undefined, undefined, true); }
  @ResponseContract(Extra.CourseSummary, 200)
  @Get('courses/summary')
  summary(@CurrentUser() user: Actor) { return this.analytics.summary(user); }
  @ResponseContract(Read.CourseRead, 200)
  @Get('courses/:course_id')
  detail(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number) { return this.repository.detail(user, id); }
  @ResponseContract(Read.CourseRead, 200)
  @Patch('courses/:course_id') @BodyContract(courseUpdate)
  update(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Body(new SchemaPipe(courseUpdate)) data: CourseUpdate) { return this.service.update(user, id, data); }
  @ResponseContract(Extra.JoinCode, 200)
  @Post('courses/:course_id/join-code') @HttpCode(200)
  rotate(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number) { return this.service.rotateCode(user, id); }
  @ResponseContract(Read.CourseRead, 200)
  @Post('courses/:course_id/instructors') @HttpCode(200) @BodyContract(assignmentInput)
  assign(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Body(new SchemaPipe(assignmentInput)) data: z.infer<typeof assignmentInput>) { return this.service.assign(user, id, data.user_id); }
  @ResponseContract(Read.CourseRead, 200)
  @Delete('courses/:course_id/instructors/:user_id')
  removeInstructor(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('user_id', idPipe) target: number) { return this.service.assign(user, id, target, false); }
  @ResponseContract(Read.Page_EnrollmentRead_, 200)
  @Get('courses/:course_id/students')
  roster(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @QueryContract(rosterQuery) query: RosterQuery) { return this.repository.roster(user, id, query); }
  @ResponseContract(Read.EnrollmentRead, 201)
  @Post('courses/:course_id/students') @BodyContract(studentInput)
  addStudent(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Body(new SchemaPipe(studentInput)) data: z.infer<typeof studentInput>) { return this.service.addStudent(user, id, data.email); }
  @ResponseContract(Read.EnrollmentRead, 200)
  @Patch('courses/:course_id/students/:user_id') @BodyContract(enrollmentInput)
  changeEnrollment(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('user_id', idPipe) target: number,
    @Body(new SchemaPipe(enrollmentInput)) data: z.infer<typeof enrollmentInput>) { return this.service.changeEnrollment(user, id, target, data.status); }
  @ResponseContract(Read.ScheduleRead.array(), 200)
  @Get('courses/:course_id/schedules')
  rules(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number) { return this.schedules.rules(user, id); }
  @ResponseContract(Read.ScheduleRead, 201)
  @Post('courses/:course_id/schedules') @BodyContract(scheduleInput)
  createSchedule(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Body(new SchemaPipe(scheduleInput)) data: ScheduleInput) { return this.schedules.save(user, id, data); }
  @ResponseContract(Read.ScheduleRead, 200)
  @Put('courses/:course_id/schedules/:schedule_id') @BodyContract(scheduleInput)
  updateSchedule(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('schedule_id', idPipe) rule: number,
    @Body(new SchemaPipe(scheduleInput)) data: ScheduleInput) { return this.schedules.save(user, id, data, rule); }
  @Delete('courses/:course_id/schedules/:schedule_id') @HttpCode(204)
  removeSchedule(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('schedule_id', idPipe) rule: number) { return this.schedules.remove(user, id, rule); }
  @ResponseContract(Extra.ScheduleOverride, 200)
  @Put('courses/:course_id/schedules/:schedule_id/override') @BodyContract(overrideInput)
  override(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('schedule_id', idPipe) rule: number,
    @Body(new SchemaPipe(overrideInput)) data: OverrideInput) { return this.schedules.override(user, id, rule, data); }
  @ResponseContract(Read.SessionRead.array(), 200)
  @Get('courses/:course_id/schedule')
  schedule(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @QueryContract(scheduleQuery) query: z.infer<typeof scheduleQuery>) { return this.schedules.upcoming(user, { ...query, course_id: id }); }
  @ResponseContract(Read.Page_AnnouncementRead_, 200)
  @Get('courses/:course_id/announcements')
  announcementList(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @QueryContract(pageQuery) query: PageQuery) { return this.announcements.list(user, query, id); }
  @ResponseContract(Read.AnnouncementRead, 201)
  @Post('courses/:course_id/announcements') @BodyContract(announcementInput)
  announcementCreate(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Body(new SchemaPipe(announcementInput)) data: AnnouncementInput) { return this.announcements.save(user, id, data); }
  @ResponseContract(Read.AnnouncementRead, 200)
  @Put('courses/:course_id/announcements/:announcement_id') @BodyContract(announcementInput)
  announcementUpdate(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('announcement_id', idPipe) post: number,
    @Body(new SchemaPipe(announcementInput)) data: AnnouncementInput) { return this.announcements.save(user, id, data, post); }
  @Delete('courses/:course_id/announcements/:announcement_id') @HttpCode(204)
  announcementArchive(@CurrentUser() user: Actor, @Param('course_id', idPipe) id: number, @Param('announcement_id', idPipe) post: number) { return this.announcements.archive(user, id, post); }
}
@Module({ imports: [ResourcesModule], controllers: [CoursesController, DiscussionsController, AnalyticsController],
  providers: [CourseRepository, CourseService, ScheduleService, AnnouncementService, DiscussionService, AnalyticsService, CourseAnalyticsService],
  exports: [CourseRepository, CourseService, ScheduleService, AnnouncementService, DiscussionService, AnalyticsService, CourseAnalyticsService] })
export class CoursesModule {}
