import { z } from 'zod';
import { positiveId } from '../common/validation';

export const intents = ['today_classes','tomorrow_classes','next_class','recent_resources','unviewed_resources','undownloaded_resources',
  'saved_resources','latest_announcements','recent_question_replies','study_recommendations','course_engagement','low_view_resources',
  'low_download_resources','unanswered_questions','grounded','question_summary'] as const;
export type Intent = typeof intents[number];
export const assistantQuery = z.object({ question: z.string().trim().min(1).max(2000),intent: z.enum(intents).nullable().optional(),
  course_id: positiveId.nullable().optional(),resource_id: positiveId.nullable().optional() }).strict();
export type AssistantQuery = z.infer<typeof assistantQuery>;
export type AssistantSource = { resource_id: number | null; file_id: number | null; course_id: number | null; title: string;
  filename: string | null; locator: string | null; url: string | null; excerpt: string | null };
export type AssistantFact = { title: string; detail: string; url: string | null; reason_code: string | null };
export type AssistantResponse = { response_type: 'structured'|'generated'|'search_results'|'unavailable'; answer: string;
  sources: AssistantSource[]; facts: AssistantFact[]; follow_ups: string[]; provider_used: boolean };
export const answerResponse = (response_type: AssistantResponse['response_type'], answer: string, extra: Partial<AssistantResponse> = {}): AssistantResponse =>
  ({ response_type,answer,sources: [],facts: [],follow_ups: [],provider_used: false,...extra });
export const sourceRead = (source: Pick<AssistantSource,'title'|'url'> & Partial<AssistantSource>): AssistantSource =>
  ({ resource_id: null,file_id: null,course_id: null,filename: null,locator: null,excerpt: null,...source });
export const factRead = (title: string, detail: string, url: string | null, reason_code: string | null = null): AssistantFact => ({ title,detail,url,reason_code });
