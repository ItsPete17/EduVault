import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { AssistantPage } from '@/pages/AssistantPage'
import { VideoPlayerDialog } from '@/components/video-player-dialog'
import * as learning from '@/services/learning'
import { file } from './fixtures'

vi.mock('@/services/learning', () => ({ getAssistantCapabilities: vi.fn(), askAssistant: vi.fn(), recentAssistantAnswers: vi.fn(), deleteAssistantAnswer: vi.fn(), openVideo: vi.fn(), getPlaybackProgress: vi.fn(), savePlaybackProgress: vi.fn() }))
const answer: learning.AssistantAnswer = { response_type:'generated', answer:'<script>alert(1)</script> [fake](https://evil.invalid)', sources:[{title:'Approved notes', filename:'notes.pdf',locator:'Page 1',url:'/resources/1',excerpt:'Normalization'}], facts:[], provider_used:true, follow_ups:[] }
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(learning.getAssistantCapabilities).mockResolvedValue({generation_enabled:false,suggestions:[{intent:'today_classes',question:'Class today?'}],notice:'Check cited materials.'})
  vi.mocked(learning.recentAssistantAnswers).mockResolvedValue([])
  vi.mocked(learning.askAssistant).mockResolvedValue(answer)
  vi.mocked(learning.openVideo).mockResolvedValue({url:'http://127.0.0.1:8000/api/v1/resources/1/files/1/stream',expiresIn:300})
  vi.mocked(learning.getPlaybackProgress).mockResolvedValue({last_position_seconds:30,max_position_seconds:40,duration_seconds:100,completed_at:null})
  vi.mocked(learning.savePlaybackProgress).mockResolvedValue({last_position_seconds:30,max_position_seconds:40,duration_seconds:100,completed_at:null})
})
const assistant = (url='/assistant') => render(<MemoryRouter initialEntries={[url]}><AssistantPage /></MemoryRouter>)
test('assistant does not generate on mount and works with disabled provider', async () => {
  assistant()
  expect(await screen.findByText(/AI-generated explanations are not configured/)).toBeInTheDocument()
  expect(learning.askAssistant).not.toHaveBeenCalled()
  expect(screen.getByRole('button',{name:'Ask EduVault'})).toBeDisabled()
})
test('structured suggestion sends explicit intent and current course scope', async () => {
  assistant('/assistant?courseId=2')
  fireEvent.click(await screen.findByRole('button',{name:'Class today?'}))
  await waitFor(() => expect(learning.askAssistant).toHaveBeenCalledWith('Class today?','today_classes',undefined,2,expect.any(AbortSignal)))
})
test('answer is escaped plain text with server sources only', async () => {
  const {container} = assistant('/assistant?resourceId=1')
  fireEvent.click(screen.getByRole('button',{name:'Summarize this resource.'}))
  expect(await screen.findByText(answer.answer)).toBeInTheDocument()
  expect(container.querySelector('script')).toBeNull()
  expect(screen.getByRole('link',{name:'[1] Approved notes'})).toHaveAttribute('href','/resources/1')
  expect(container.querySelector('a[href*="evil"]')).toBeNull()
})
test('recent answer with inaccessible citation has no source link and can be deleted', async () => {
  vi.mocked(learning.recentAssistantAnswers).mockResolvedValue([{id:8,question:'Old answer',created_at:'2026-09-13T00:00:00Z',response:{...answer,sources:[{...answer.sources[0]!,url:null}]}}])
  assistant()
  fireEvent.click(await screen.findByRole('button',{name:/^Old answer/}))
  expect(screen.getByText(/Approved notes · no longer available/)).toBeInTheDocument()
  expect(screen.queryByRole('link',{name:/Approved notes/})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'Delete saved answer: Old answer'}))
  await waitFor(() => expect(learning.deleteAssistantAnswer).toHaveBeenCalledWith(8))
})
test('assistant shows safe service errors', async () => {
  vi.mocked(learning.askAssistant).mockRejectedValue(new Error('Please try again later.'))
  assistant()
  fireEvent.click(await screen.findByRole('button',{name:'Class today?'}))
  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again later.')
})
test('assistant cancellation aborts the request', async () => {
  vi.mocked(learning.askAssistant).mockReturnValue(new Promise(() => {}))
  assistant()
  fireEvent.click(await screen.findByRole('button',{name:'Class today?'}))
  fireEvent.click(await screen.findByRole('button',{name:'Cancel'}))
  expect(vi.mocked(learning.askAssistant).mock.calls[0]![4]!.aborted).toBe(true)
})
const player = () => render(<VideoPlayerDialog resourceId={1} file={{...file,extension:'mp4',originalFilename:'lesson.mp4',mimeType:'video/mp4'}} onClose={vi.fn()} onDownload={vi.fn()} />)
test('native player uses credentialed token-free URL and resumes progress', async () => {
  player()
  const video = await screen.findByLabelText('lesson.mp4') as HTMLVideoElement
  expect(video).toHaveAttribute('crossorigin','use-credentials')
  expect(video.getAttribute('src')).not.toContain('?')
  Object.defineProperty(video,'duration',{configurable:true,value:100})
  fireEvent.loadedMetadata(video)
  expect(video.currentTime).toBe(30)
  expect(learning.savePlaybackProgress).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'Restart from beginning'}))
  expect(video.currentTime).toBe(0)
})
test('player queues final progress during an in-flight save', async () => {
  let done!: (value: learning.PlaybackProgress) => void
  vi.mocked(learning.savePlaybackProgress).mockImplementationOnce(() => new Promise((resolve) => {done=resolve}))
  const rendered = player()
  const video = await screen.findByLabelText('lesson.mp4') as HTMLVideoElement
  Object.defineProperty(video,'duration',{configurable:true,value:100})
  fireEvent.play(video)
  video.currentTime=80
  fireEvent.pause(video)
  rendered.unmount()
  await act(async () => done({last_position_seconds:0,max_position_seconds:0,duration_seconds:100,completed_at:null}))
  await waitFor(() => expect(learning.savePlaybackProgress).toHaveBeenLastCalledWith(1,file.id,80,100,false))
})
test('video access denial leaves no playable element', async () => {
  vi.mocked(learning.openVideo).mockRejectedValue(new Error('Access changed.'))
  player()
  expect(await screen.findByRole('alert')).toHaveTextContent('Access changed.')
  expect(screen.queryByLabelText('lesson.mp4')).not.toBeInTheDocument()
})
