import { apiClient } from '@/services/api'
import { toApiError } from '@/services/api-error'

export type PlaybackProgress = { last_position_seconds: number; max_position_seconds: number; duration_seconds: number | null; completed_at: string | null }
export type AssistantSource = { title: string; filename: string | null; locator: string | null; url: string | null; excerpt: string | null }
export type AssistantHistoryItem = { id: number; question: string; created_at: string; response: AssistantAnswer }
export async function recentAssistantAnswers(): Promise<AssistantHistoryItem[]> {
  try { return (await apiClient.get('/assistant/history')).data } catch (error) { throw toApiError(error, 'Saved answers unavailable.') }
}
export async function deleteAssistantAnswer(id: number) {
  try { await apiClient.delete(`/assistant/history/${id}`) } catch (error) { throw toApiError(error, 'Unable to remove saved answer.') }
}
export type AssistantFact = { title: string; detail: string; url: string | null; reason_code: string | null }
export type AssistantAnswer = { response_type: 'structured' | 'generated' | 'search_results' | 'unavailable'; answer: string; sources: AssistantSource[]; facts: AssistantFact[]; provider_used: boolean; follow_ups: string[] }
export type AssistantCapabilities = { generation_enabled: boolean; suggestions: { intent: string; question: string }[]; notice: string }
export type KnowledgeState = { status: 'pending' | 'ready' | 'failed' | 'not_supported'; chunk_count: number; error_summary: string | null }
const filePath = (resource: number, file: number) => `/resources/${resource}/files/${file}`

export async function openVideo(resource: number, file: number) {
  try {
    const { data } = await apiClient.post<{ stream_path: string; expires_in: number }>(filePath(resource, file) + '/stream-session')
    const base = new URL(apiClient.defaults.baseURL!, window.location.origin)
    const url = new URL(data.stream_path, base.origin)
    if (url.origin !== base.origin || url.search || url.hash || !url.pathname.endsWith('/stream')) throw new Error('Invalid stream address')
    return { url: url.href, expiresIn: data.expires_in }
  } catch (error) { throw toApiError(error, 'Video authorization unavailable. Your access may have changed.') }
}
export async function getPlaybackProgress(resource: number, file: number): Promise<PlaybackProgress | null> {
  try { return (await apiClient.get(filePath(resource, file) + '/progress')).data }
  catch (error) { throw toApiError(error, 'Unable to load playback progress.') }
}
export async function savePlaybackProgress(resource: number, file: number, position: number, duration: number, ended = false): Promise<PlaybackProgress> {
  try { return (await apiClient.put(filePath(resource, file) + '/progress', { position_seconds: position, duration_seconds: Number.isFinite(duration) && duration > 0 ? duration : null, ended })).data }
  catch (error) { throw toApiError(error, 'Playback access or progress is no longer available.') }
}
export async function getAssistantCapabilities(): Promise<AssistantCapabilities> {
  try { return (await apiClient.get('/assistant/capabilities')).data }
  catch (error) { throw toApiError(error, 'Unable to load assistant capabilities.') }
}
export async function askAssistant(question: string, intent?: string, resourceId?: number, courseId?: number, signal?: AbortSignal): Promise<AssistantAnswer> {
  try { return (await apiClient.post('/assistant/query', { question, intent, resource_id: resourceId, course_id: courseId }, { signal, timeout: 65000 })).data }
  catch (error) { throw toApiError(error, 'The assistant is unavailable. Please try again.') }
}
export async function knowledgeStatus(resource: number, file: number, retry = false): Promise<KnowledgeState> {
  try { return (await apiClient.request({ method: retry ? 'POST' : 'GET', url: filePath(resource, file) + '/knowledge', timeout: 40000 })).data }
  catch (error) { throw toApiError(error, 'Index status unavailable.') }
}
