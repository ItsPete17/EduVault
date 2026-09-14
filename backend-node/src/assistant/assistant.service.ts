import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import { Actor } from '../auth/auth.guard';
import { Configuration } from '../config/settings';
import { Database } from '../database/database.module';
import { ApiError, forbidden, notFound } from '../common/errors';
import { audit } from '../common/http';
import { ProcessLimiter } from '../common/rate-limit';
import { CourseRepository } from '../courses/course.repository';
import { ScheduleService } from '../courses/schedule.service';
import { resourceAccess } from '../resources/access.policy';
import { AssistantRepository } from './assistant.repository';
import { AssistantProvider } from './assistant.provider';
import { AssistantFact, AssistantQuery, AssistantResponse, AssistantSource, Intent, answerResponse, factRead, sourceRead } from './assistant.schemas';

const studentSuggestions: [Intent,string][] = [['today_classes','Do I have class today?'],['tomorrow_classes','What classes do I have tomorrow?'],
  ['next_class','What is my next class?'],['recent_resources','What was uploaded this week?'],['unviewed_resources',"What haven't I viewed yet?"],
  ['undownloaded_resources',"What haven't I downloaded yet?"],['latest_announcements','Show my latest announcements.'],['study_recommendations','What should I study next?'],
  ['recent_question_replies','Which of my questions received lecturer replies?'],['saved_resources','Show my saved resources.']];
const lecturerSuggestions: [Intent,string][] = [['today_classes','What classes do I teach today?'],['course_engagement','Which class has the lowest resource engagement?'],
  ['low_view_resources','Which resources have low view rates?'],['low_download_resources','Which resources have low download rates?'],
  ['unanswered_questions','What questions are still unanswered?'],['question_summary','Summarize recent questions from my class.']];
export function inferIntent(question: string): Intent {
  const text = question.toLowerCase().replaceAll('’',"'").replace(/\bi\b\s*/g,'');
  const matches: [string,Intent][] = [['unanswered','unanswered_questions'],['lowest','course_engagement'],['low view','low_view_resources'],['low download','low_download_resources'],
    ['study next','study_recommendations'],["haven't viewed",'unviewed_resources'],['not viewed','unviewed_resources'],["haven't downloaded",'undownloaded_resources'],
    ['not downloaded','undownloaded_resources'],['saved','saved_resources'],['announcement','latest_announcements'],['replies','recent_question_replies'],
    ['tomorrow','tomorrow_classes'],['today','today_classes'],['next class','next_class'],['uploaded','recent_resources'],["what's new",'recent_resources']];
  return matches.find(([needle]) => text.includes(needle))?.[1] ?? (text.includes('summar') && text.includes('question') ? 'question_summary' : 'grounded');
}
const questionUrl = (row: { resource_id: number; course_id: number | null }) => `/resources/${row.resource_id}`+(row.course_id ? `?courseId=${row.course_id}` : '');
type ContextItem = { source: number; title: string; locator: string | null; text: string };
// Match the reference's Unicode JSON character budget, including separators.
const contextJson = (items: ContextItem[]) => '['+items.map(item => '{'+Object.entries(item).map(([key,value]) => JSON.stringify(key)+': '+JSON.stringify(value)).join(', ')+'}').join(', ')+']';

@Injectable()
export class AssistantService {
  constructor(private readonly database: Database,private readonly configuration: Configuration,private readonly courses: CourseRepository,
    private readonly schedules: ScheduleService,private readonly provider: AssistantProvider,private readonly limiter: ProcessLimiter) {}
  capabilities(user: Actor) {
    return { generation_enabled: this.provider.configured,suggestions: (user.role === 'student' ? studentSuggestions : lecturerSuggestions).map(([intent,question]) => ({ intent,question })),
      history_mode: 'recent_twenty',notice: 'Generated explanations may contain mistakes. Check cited materials.' };
  }
  async query(user: Actor, query: AssistantQuery): Promise<AssistantResponse> {
    if (query.course_id) await this.courses.require(user,query.course_id);
    if (query.resource_id && !(await this.database.$queryRaw<{ id: number }[]>`SELECT r.id FROM resources r WHERE r.id=${query.resource_id} AND ${resourceAccess(user,true)}`).length) throw notFound('Resource not found');
    const intent = query.intent ?? inferIntent(query.question), settings = this.configuration.value;
    if (['course_engagement','low_view_resources','low_download_resources','unanswered_questions','question_summary'].includes(intent) && user.role === 'student') throw forbidden('Teaching insights are restricted to instructors and administrators.');
    const generated = intent === 'grounded' || intent === 'question_summary';
    if (settings.rateLimitEnabled) {
      const retry = this.limiter.retry(generated ? 'assistant-generation' : 'assistant-structured',String(user.id),generated ? settings.aiRateLimitRequests : 120,settings.aiRateLimitWindowSeconds);
      if (retry !== null) throw new ApiError(429,'Too many requests. Please try again later.',{ 'Retry-After': String(retry) });
    }
    const repo = new AssistantRepository(this.database,user,query);
    if (generated) return this.generate(repo,query,intent);
    const facts: AssistantFact[] = [];
    let answer = 'Current EduVault information. Results are limited to 12 items.';
    const schedule = ['today_classes','tomorrow_classes','next_class'].includes(intent);
    if (schedule) {
      const now = DateTime.now().setZone(settings.appTimezone), start = now.plus({ days: intent === 'tomorrow_classes' ? 1 : 0 }).toISODate()!;
      let sessions = await this.schedules.upcoming(user,{ start_date: start,days: intent === 'next_class' ? 31 : 1,course_id: query.course_id ?? undefined,active_only: true,limit: 16000 });
      if (intent === 'next_class') sessions = sessions.filter(session => session.status !== 'cancelled' && DateTime.fromISO(session.starts_at).toMillis() >= now.toMillis()).slice(0,1);
      for (const session of sessions.slice(0,12)) facts.push(factRead(session.course_title,
        `${session.date} ${session.starts_at.slice(11,16)}–${session.ends_at.slice(11,16)} · ${session.location} · ${session.status} · ${session.timezone}`+(session.note ? ` · ${session.note}` : ''),`/classes/${session.course_id}?tab=schedule`));
      answer = facts.length ? 'Your class schedule, including recorded changes and cancellations.' : 'No classes found in this schedule window.';
    } else if (intent === 'latest_announcements') {
      for (const row of await repo.announcements()) facts.push(factRead(row.title,row.body,`/classes/${row.course_id}?tab=announcements`));
    } else if (intent === 'recent_question_replies' || intent === 'unanswered_questions') {
      for (const row of await repo.questions(intent)) facts.push(factRead(row.title,intent === 'recent_question_replies' ? 'Lecturer/Admin reply available' : 'Open question with no visible replies',questionUrl(row)));
    } else if (['course_engagement','low_view_resources','low_download_resources'].includes(intent)) {
      for (const row of await repo.engagement(intent)) {
        if (intent === 'course_engagement') facts.push(factRead(row.course_title,row.rate === null ? 'No active students; rate unavailable'
          : `${Math.round(row.rate*100)}% resource/student view coverage across ${row.resources} approved resources`,`/classes/${row.course_id}?tab=analytics`));
        else facts.push(factRead(row.title,`${row.course_title} · viewed ${row.viewers}/${row.students} · downloaded ${row.downloaders}/${row.students}`,`/resources/${row.resource_id}`));
      }
      answer = 'Current active Student cohort; distinct students, not event totals. Engagement is not proof of learning.';
    } else {
      for (const row of await repo.resources(intent,intent === 'study_recommendations' ? 5 : 12)) {
        let detail = 'Approved learning material', reason: string | null = null;
        if (intent === 'study_recommendations') {
          reason = row.viewed ? 'RECENT_RESOURCE' : 'UNVIEWED_RESOURCE';
          detail = row.viewed ? 'Recently approved material to revisit.' : 'Not yet opened in EduVault; newest eligible materials are shown first.';
          detail += ` Approved ${row.approved_at.toISOString().slice(0,10)}.`+(row.course_title ? ` Class: ${row.course_title}.` : ' Public catalog material.');
        } else if (intent === 'undownloaded_resources') detail = 'No explicit download recorded for any file in this resource. This does not imply you have not studied it.';
        facts.push(factRead(row.title,detail,`/resources/${row.id}`,reason));
      }
    }
    if (!facts.length && !schedule) answer = 'No matching information in your currently accessible scope.';
    return answerResponse('structured',answer,{ facts });
  }
  private async generate(repo: AssistantRepository, query: AssistantQuery, intent: Intent): Promise<AssistantResponse> {
    const sources: AssistantSource[] = [], context: string[] = [], settings = this.configuration.value;
    if (intent === 'question_summary') {
      for (const row of await repo.questions(intent)) {
        sources.push(sourceRead({ resource_id: row.resource_id,course_id: row.course_id,title: row.title,locator: 'Question',url: questionUrl(row) }));
        context.push(row.title+'\n'+row.body);
      }
    } else {
      const stops = new Set(['explain','summarize','this','the','from','my','based','on','what','does','say','about','lecture','notes','please']);
      const words = query.question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      const terms = [...words.filter(word => !stops.has(word)).map(word => '"'+word+'"').join(' OR ')].slice(0,1000).join('');
      const overview = Boolean(query.resource_id && (!terms || /summari[sz]e|main point/i.test(query.question)));
      for (const row of await repo.chunks(terms,settings.aiTopKResourceChunks,overview)) {
        sources.push(sourceRead({ resource_id: row.resource_id,file_id: row.file_id,title: row.title,filename: row.original_filename,
          locator: row.source_locator,url: `/resources/${row.resource_id}`,excerpt: [...row.text].slice(0,300).join('') }));
        context.push(row.text);
      }
    }
    const bounded: ContextItem[] = [], selected: AssistantSource[] = [];
    for (let index=0;index<sources.length;index++) {
      const source = sources[index]!, item = { source: bounded.length+1,title: source.title,locator: source.locator,text: context[index]! };
      if ([...contextJson([...bounded,item])].length > settings.aiMaxContextChars) break;
      bounded.push(item); selected.push(source);
    }
    if (!bounded.length) return answerResponse('search_results',"I couldn't find relevant text in your accessible materials. Try a specific topic or ask your lecturer to index the attachment. No general explanation was generated.");
    if (!this.provider.configured) return answerResponse('search_results','AI-generated answers are not configured in this environment. These accessible sources may help.',{ sources: selected });
    const started = performance.now(), abort = new AbortController(); let category = 'success', timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_,reject) => { timer = setTimeout(() => { abort.abort(); reject(new Error('Provider deadline')); },settings.aiRequestTimeoutSeconds*1000); });
      let answer = await Promise.race([this.provider.generate(query.question,contextJson(bounded),abort.signal),timeout]);
      if (typeof answer !== 'string' || !answer.trim()) throw new Error('Invalid answer');
      answer = [...answer].slice(0,settings.aiMaxOutputTokens*8).join('');
      if (settings.aiApiKey && answer.includes(settings.aiApiKey)) throw new Error('Unsafe provider answer');
      return answerResponse('generated',answer,{ sources: selected,provider_used: true,follow_ups: ['Explain this more simply.','Summarize the main idea.'] });
    } catch {
      category = 'unavailable';
      return answerResponse('unavailable','The explanation service is temporarily unavailable. Your accessible sources are still available.',{ sources: selected });
    } finally {
      if (timer) clearTimeout(timer);
      audit('assistant_generation',{ provider: this.provider.name,duration_ms: Math.round(performance.now()-started),category,chunk_count: bounded.length });
    }
  }
}
