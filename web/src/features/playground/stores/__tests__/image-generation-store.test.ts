import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  HTTP1_IMAGE_REQUEST_LIMIT,
  NOVELAI_IMAGE_REQUEST_LIMIT,
} from '../../lib/image-task-queue'
import {
  INTERRUPTED_TASK_MESSAGE,
  MAX_CONCURRENT_IMAGE_TASKS,
  NOT_SENT_TASK_MESSAGE,
  useImageGenerationStore,
  type StartImageTaskInput,
} from '../image-generation-store'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))

vi.mock('@/lib/api', () => ({ api: { post } }))

const input = (prompt: string, model = 'gpt-image-1'): StartImageTaskInput => ({
  model,
  prompt,
  size: '1024x1024',
  quality: 'low',
  n: 1,
  responseFormat: 'b64_json',
  request: {
    route: 'generations',
    path: '/pg/images/generations',
    body: { model, prompt },
  },
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const state = () => useImageGenerationStore.getState()
const statuses = () => state().tasks.map((task) => task.status)
const count = (status: string) =>
  statuses().filter((item) => item === status).length

describe('image generation store', () => {
  beforeEach(() => {
    post.mockReset()
    localStorage.clear()
    sessionStorage.clear()
    useImageGenerationStore.setState({ records: [], tasks: [] })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('lines up to the limit and sends a few at a time over HTTP/1.1', async () => {
    const pending = Array.from({ length: MAX_CONCURRENT_IMAGE_TASKS }, () =>
      deferred<{ data: { data: { b64_json: string }[] } }>()
    )
    let call = 0
    post.mockImplementation(() => pending[call++].promise)

    for (let index = 0; index < MAX_CONCURRENT_IMAGE_TASKS; index++) {
      expect(state().startImageTask(input(`p${index}`))).toBe(true)
    }
    expect(state().startImageTask(input('one too many'))).toBe(false)
    expect(state().tasks).toHaveLength(MAX_CONCURRENT_IMAGE_TASKS)
    // jsdom reports no protocol, which counts as HTTP/1.1.
    expect(post).toHaveBeenCalledTimes(HTTP1_IMAGE_REQUEST_LIMIT)
    expect(count('generating')).toBe(HTTP1_IMAGE_REQUEST_LIMIT)
    expect(count('queued')).toBe(
      MAX_CONCURRENT_IMAGE_TASKS - HTTP1_IMAGE_REQUEST_LIMIT
    )
    // The oldest queued task is sent first.
    expect(post.mock.calls.map((args) => args[1].prompt)).toEqual([
      'p0',
      'p1',
      'p2',
      'p3',
    ])

    pending[0].resolve({ data: { data: [{ b64_json: 'aW1hZ2U=' }] } })
    await vi.waitFor(() =>
      expect(post).toHaveBeenCalledTimes(HTTP1_IMAGE_REQUEST_LIMIT + 1)
    )
    expect(post.mock.calls.at(-1)?.[1].prompt).toBe('p4')
    expect(state().records).toHaveLength(1)
  })

  it('sends at most two NovelAI images at once without holding back other models', () => {
    post.mockReturnValue(new Promise(() => {}))
    const nai = 'nai-diffusion-4-5-full'
    state().startImageTask(input('n1', nai))
    state().startImageTask(input('n2', nai))
    state().startImageTask(input('n3', nai))
    state().startImageTask(input('g1'))
    expect(post.mock.calls.map((args) => args[1].prompt)).toEqual([
      'n1',
      'n2',
      'g1',
    ])
    expect(NOVELAI_IMAGE_REQUEST_LIMIT).toBe(2)
    const waiting = state().tasks.filter((task) => task.status === 'queued')
    expect(waiting.map((task) => task.prompt)).toEqual(['n3'])
  })

  it('never sends a queued task that was cancelled', async () => {
    const first = deferred<{ data: { data: never[] } }>()
    post.mockReturnValueOnce(first.promise)
    post.mockReturnValue(new Promise(() => {}))
    const nai = 'nai-diffusion-4-5-full'
    state().startImageTask(input('n1', nai))
    state().startImageTask(input('n2', nai))
    state().startImageTask(input('n3', nai))
    const queued = state().tasks.find((task) => task.prompt === 'n3')
    expect(queued?.status).toBe('queued')
    state().removeTask(queued?.id ?? '')

    first.resolve({ data: { data: [] } })
    await vi.waitFor(() => expect(count('error')).toBe(1))
    expect(post.mock.calls.map((args) => args[1].prompt)).toEqual(['n1', 'n2'])
  })

  it('saves the result as a record shown from a Blob', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:local/1')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL }))
    const response = deferred<{ data: { data: { b64_json: string }[] } }>()
    post.mockReturnValue(response.promise)
    state().startImageTask(input('fox'))
    response.resolve({ data: { data: [{ b64_json: 'aW1hZ2U=' }] } })
    await vi.waitFor(() => expect(state().records).toHaveLength(1))

    const [record] = state().records
    expect(record.prompt).toBe('fox')
    expect(record.images[0].url).toBe('blob:local/1')
    const blob = createObjectURL.mock.calls[0]?.[0]
    expect(blob.type).toBe('image/png')
    expect(blob.size).toBe(5)
    expect(state().tasks).toHaveLength(0)
  })

  it('keeps showing base64 images where object URLs are unavailable', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: undefined }))
    post.mockResolvedValue({ data: { data: [{ b64_json: 'aW1hZ2U=' }] } })
    state().startImageTask(input('fox'))
    await vi.waitFor(() => expect(state().records).toHaveLength(1))
    expect(state().records[0].images[0].url).toBe(
      'data:image/png;base64,aW1hZ2U='
    )
  })

  it('keeps a failed task with its error until dismissed', async () => {
    post.mockRejectedValue(new Error('upstream failed'))
    state().startImageTask(input('fox'))
    await vi.waitFor(() => expect(state().tasks[0]?.status).toBe('error'))
    const [task] = state().tasks
    expect(task.errorMsg).toBe('upstream failed')
    state().removeTask(task.id)
    expect(state().tasks).toHaveLength(0)
  })

  it('after a reload reports sent tasks as interrupted and queued ones as not sent', async () => {
    post.mockReturnValue(new Promise(() => {}))
    const nai = 'nai-diffusion-4-5-full'
    state().startImageTask(input('sent 1', nai))
    state().startImageTask(input('sent 2', nai))
    state().startImageTask(input('waiting', nai))
    expect(sessionStorage.getItem('playground_image_tasks')).toContain(
      'waiting'
    )

    useImageGenerationStore.setState({ tasks: [] })
    await state().hydrate()
    const messages = Object.fromEntries(
      state().tasks.map((task) => [task.prompt, task.errorMsg])
    )
    expect(messages).toEqual({
      'sent 1': INTERRUPTED_TASK_MESSAGE,
      'sent 2': INTERRUPTED_TASK_MESSAGE,
      waiting: NOT_SENT_TASK_MESSAGE,
    })
    expect(statuses()).toEqual(['error', 'error', 'error'])
  })

  it('posts each request to its own endpoint', async () => {
    post.mockResolvedValue({ data: { data: [{ b64_json: 'aW1hZ2U=' }] } })
    const form = new FormData()
    form.append('model', 'gpt-image-2.5')
    state().startImageTask({
      ...input('with a reference'),
      request: { route: 'edits', path: '/pg/images/edits', body: form },
    })
    await vi.waitFor(() => expect(state().records).toHaveLength(1))
    expect(post).toHaveBeenCalledWith('/pg/images/edits', form)
  })

  it('reads the picture out of a chat reply', async () => {
    post.mockResolvedValue({
      data: {
        choices: [
          {
            message: {
              role: 'assistant',
              content: '![image](data:image/jpeg;base64,/9j/4AAQ)',
            },
          },
        ],
      },
    })
    state().startImageTask({
      ...input('banana', 'gemini-2.5-flash-image'),
      request: {
        route: 'chat',
        path: '/pg/chat/completions',
        body: { model: 'gemini-2.5-flash-image' },
      },
    })
    await vi.waitFor(() => expect(state().records).toHaveLength(1))
    expect(post.mock.calls[0][0]).toBe('/pg/chat/completions')
    expect(state().records[0].images).toEqual([
      { url: 'data:image/jpeg;base64,/9j/4AAQ' },
    ])
  })

  it('shows the model reply when it answered with text only', async () => {
    post.mockResolvedValue({
      data: {
        choices: [{ message: { content: 'I cannot draw that.' } }],
      },
    })
    state().startImageTask({
      ...input('refused', 'gemini-2.5-flash-image'),
      request: {
        route: 'chat',
        path: '/pg/chat/completions',
        body: {},
      },
    })
    await vi.waitFor(() => expect(state().tasks[0]?.status).toBe('error'))
    expect(state().tasks[0].errorMsg).toBe('I cannot draw that.')
    expect(state().records).toHaveLength(0)
  })

  it('preserves image/gif Blob MIME and animation metadata for gpt-image-2.6 GIF tasks', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:local/gif-1')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL }))
    const gifBase64 = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
    post.mockResolvedValue({
      data: { output_format: 'gif', data: [{ b64_json: gifBase64 }] },
    })

    state().startImageTask({
      ...input('dancing fox', 'gpt-image-2.6'),
      outputFormat: 'gif',
      frameCount: 9,
      frameDurationMs: 200,
    })
    await vi.waitFor(() => expect(state().records).toHaveLength(1))

    const [record] = state().records
    expect(record.outputFormat).toBe('gif')
    expect(record.frameCount).toBe(9)
    expect(record.frameDurationMs).toBe(200)
    expect(record.images).toEqual([
      { url: 'blob:local/gif-1', mimeType: 'image/gif' },
    ])
    const blob = createObjectURL.mock.calls[0]?.[0]
    expect(blob.type).toBe('image/gif')
  })
})
