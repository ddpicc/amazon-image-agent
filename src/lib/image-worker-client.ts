type RemoteTaskStatus = 'pending' | 'processing' | 'completed' | 'failed'

export interface RemoteTaskOutput {
  url: string
  revised_prompt: string | null
}

export interface RemoteTaskError {
  message: string
}

export interface RemoteTaskRecord {
  created: number
  id: string
  model: string
  object: string
  progress: number
  status: RemoteTaskStatus
  task_info?: {
    type?: string
  } | null
  usage?: {
    cost?: number | null
    cost_status?: string | null
    currency?: string | null
  } | null
  data?: RemoteTaskOutput[] | null
  error: RemoteTaskError | null
}

export interface SubmitRemoteTaskInput {
  prompt: string
  size?: string | null
  model?: string | null
  referenceImageUrls: string[]
  callbackUrl?: string | null
}

export interface SubmitRemoteTaskResult {
  requestId: string
  status: string
  statusMessage: string
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} environment variable is not set`)
  }
  return value
}

function getWorkerBaseUrl(): string {
  return requireEnv('IMAGE_WORKER_BASE_URL').replace(/\/+$/, '')
}

function getWorkerApiKey(): string {
  return requireEnv('IMAGE_WORKER_API_KEY')
}

function getRequestTimeoutMs(): number {
  const raw = Number(process.env.IMAGE_WORKER_TIMEOUT_MS || 15000)
  return Number.isFinite(raw) && raw > 0 ? raw : 15000
}

function createTimeoutSignal(): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
    return AbortSignal.timeout(getRequestTimeoutMs())
  }
  return undefined
}

async function parseJson(response: Response) {
  return response.json().catch(() => null) as Promise<any>
}

const REMOTE_REFERENCE_IMAGE_ERROR_MESSAGES: Record<string, string> = {
  reference_image_url_invalid: '参考图地址无效，请重新上传参考图后再试。',
  reference_image_url_protocol_not_allowed: '参考图地址不受支持，请重新上传参考图后再试。',
  reference_image_private_host_not_allowed: '参考图地址不允许访问，请重新上传参考图后再试。',
  reference_image_private_ip_not_allowed: '参考图地址不允许访问，请重新上传参考图后再试。',
  reference_image_host_not_resolved: '参考图地址无法解析，请重新上传参考图后再试。',
  reference_image_fetch_failed: '参考图读取失败，可能已失效或无法访问，请重新上传参考图后再试。',
  reference_image_fetch_error: '参考图读取失败，请重新上传参考图后再试。',
  reference_image_too_large: '参考图超过 15 MB，请压缩或转换后重新上传。',
  reference_image_too_many_redirects: '参考图地址重定向次数过多，请重新上传参考图后再试。',
  reference_image_redirect_without_location: '参考图地址重定向异常，请重新上传参考图后再试。',
  reference_image_empty_body: '参考图为空文件，请重新上传。',
  reference_image_content_type_not_allowed: '参考图格式不支持（如 AVIF、GIF、HEIC 等），仅支持 JPG、PNG、WEBP，请将参考图转换格式后重新上传。',
}

function getRemoteImageSubmitErrorMessage(payload: any, status: number): string {
  const code = typeof payload?.code === 'string' ? payload.code : ''
  const rawMessage = typeof payload?.error === 'string' ? payload.error : ''
  if (rawMessage === 'Invalid reference image') {
    return REMOTE_REFERENCE_IMAGE_ERROR_MESSAGES[code]
      || `参考图无效${code ? `（${code}）` : ''}，请转换为 JPG、PNG 或 WEBP 后重新上传。`
  }
  return rawMessage || `Remote image worker submit failed: ${status}`
}

export async function listRemoteImageModels(): Promise<string[]> {
  const response = await fetch(`${getWorkerBaseUrl()}/v1/models`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${getWorkerApiKey()}`,
    },
    cache: 'no-store',
    signal: createTimeoutSignal(),
  })

  const payload = await parseJson(response)
  if (!response.ok) {
    throw new Error(payload?.error || `Remote image worker model list failed: ${response.status}`)
  }

  if (!Array.isArray(payload?.data)) {
    throw new Error('Remote image worker model list returned an invalid payload')
  }

  return Array.from(new Set<string>(
    payload.data
      .map((item: unknown) => (
        item && typeof item === 'object' && 'id' in item && typeof item.id === 'string'
          ? item.id.trim()
          : ''
      ))
      .filter(Boolean),
  ))
}

export async function submitRemoteImageTask(input: SubmitRemoteTaskInput): Promise<SubmitRemoteTaskResult> {
  const isEditRequest = input.referenceImageUrls.length > 0
  const endpoint = isEditRequest ? '/v1/async/images/edits' : '/v1/async/images/generations'
  const model = input.model?.trim()
  if (!model) {
    throw new Error('Image model is required')
  }
  const body = isEditRequest
    ? {
        model,
        prompt: input.prompt,
        image: input.referenceImageUrls,
        size: input.size ?? '1024x1024',
        n: 1,
        ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
      }
    : {
        model,
        prompt: input.prompt,
        size: input.size ?? '1024x1024',
        quality: 'medium',
        n: 1,
        ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
      }

  const response = await fetch(`${getWorkerBaseUrl()}${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${getWorkerApiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: createTimeoutSignal(),
  })

  const payload = await parseJson(response)
  if (!response.ok) {
    throw new Error(getRemoteImageSubmitErrorMessage(payload, response.status))
  }

  if (!payload?.id || !payload?.status) {
    throw new Error('Remote image worker submit returned an invalid payload')
  }

  return {
    requestId: payload.id,
    status: payload.status,
    statusMessage: payload.statusMessage || '',
  }
}

export async function fetchRemoteImageTask(remoteRequestId: string): Promise<RemoteTaskRecord> {
  const response = await fetch(`${getWorkerBaseUrl()}/v1/async/images/tasks/${remoteRequestId}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${getWorkerApiKey()}`,
    },
    cache: 'no-store',
    signal: createTimeoutSignal(),
  })

  const payload = await parseJson(response)
  if (!response.ok) {
    throw new Error(payload?.error || `Remote image worker status fetch failed: ${response.status}`)
  }

  if (!payload?.id || !payload?.status) {
    throw new Error('Remote image worker status returned an invalid payload')
  }

  return payload as RemoteTaskRecord
}
