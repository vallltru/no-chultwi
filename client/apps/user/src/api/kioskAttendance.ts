const KIOSK_API_PATH = '/api/v1/kiosk'
const DEVICE_ID_STORAGE_KEY = 'kiosk.deviceId'
const DEVICE_KEY_STORAGE_KEY = 'kiosk.deviceKey'
const REQUEST_TIMEOUT_MS = 30_000

export type KioskCredentials = {
  deviceId: string
  deviceKey: string
}

export type CurrentSessionResponse = {
  course: {
    courseId: string
    courseCode: string
    name: string
  }
  serverTime: string
  session: {
    sessionId: string
    week: number
    sessionNumber: number
    openAt: string
    lateFrom: string
    closeAt: string
  } | null
}

export type AttendanceStatus = 'PRESENT' | 'LATE'

export type RecognitionCandidate = {
  name: string
  department: string
  admissionYear: number
}

type AlreadyCheckedIn = {
  result: 'ALREADY_CHECKED_IN'
  status: AttendanceStatus
  checkedInAt?: string | null
}

export type RecognitionResponse =
  | { result: 'MATCHED'; recognitionToken: string; expiresAt: string; candidate: RecognitionCandidate }
  | { result: 'RETRY'; message: string }
  | AlreadyCheckedIn
  | { result: 'ATTENDANCE_LOCKED'; message: string }

export type CheckInResponse = (
  | { result: 'CHECKED_IN'; status: AttendanceStatus; checkedInAt: string }
  | AlreadyCheckedIn
) & { sessionId: string }

export class KioskApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId?: string

  constructor(status: number, code: string, message: string, requestId?: string) {
    super(message)
    this.name = 'KioskApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
  }

  get retryable() {
    return this.code === 'NETWORK_ERROR' || this.code === 'INVALID_RESPONSE' || this.status === 429 || this.status >= 500
  }
}

export function readKioskCredentials(): KioskCredentials | null {
  try {
    const deviceId = localStorage.getItem(DEVICE_ID_STORAGE_KEY)
    const deviceKey = localStorage.getItem(DEVICE_KEY_STORAGE_KEY)
    return deviceId && deviceKey ? { deviceId, deviceKey } : null
  } catch {
    return null
  }
}

export function saveKioskCredentials(credentials: KioskCredentials) {
  const deviceId = credentials.deviceId.trim()
  const deviceKey = credentials.deviceKey.trim()

  if (!deviceId || !deviceKey) {
    throw new Error('단말기 ID와 키를 입력해 주세요.')
  }

  try {
    new Headers({ 'X-Device-Id': deviceId, 'X-Device-Key': deviceKey })
  } catch {
    throw new Error('단말기 ID와 키의 입력 형식을 확인해 주세요.')
  }

  localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId)
  localStorage.setItem(DEVICE_KEY_STORAGE_KEY, deviceKey)
}

async function kioskFetch<T>(path: string, init: RequestInit, signal?: AbortSignal): Promise<T> {
  const credentials = readKioskCredentials()
  if (!credentials) {
    throw new KioskApiError(0, 'DEVICE_NOT_CONFIGURED', '단말기 ID와 키를 설정해 주세요.')
  }

  const requestId = crypto.randomUUID()
  const headers = new Headers(init.headers)
  headers.set('X-Device-Id', credentials.deviceId)
  headers.set('X-Device-Key', credentials.deviceKey)
  headers.set('X-Request-Id', requestId)

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${KIOSK_API_PATH}${path}`, {
      ...init,
      headers,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new KioskApiError(0, 'NETWORK_ERROR', '서버에 연결할 수 없어요. 다시 시도해 주세요.', requestId)
  }

  const body = await response.json().catch(() => null)
  const responseId = response.headers.get('X-Request-Id') ?? requestId
  if (!response.ok) {
    throw new KioskApiError(
      response.status,
      typeof body?.code === 'string' ? body.code : 'HTTP_ERROR',
      typeof body?.message === 'string' ? body.message : '서버에서 요청을 처리하지 못했어요.',
      typeof body?.requestId === 'string' ? body.requestId : responseId,
    )
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new KioskApiError(response.status, 'INVALID_RESPONSE', '서버 응답을 확인할 수 없어요.', responseId)
  }

  return body as T
}

export function fetchCurrentSession(signal?: AbortSignal) {
  return kioskFetch<CurrentSessionResponse>('/current-session', { method: 'GET' }, signal)
}

export function recognizeFace(
  params: { courseId: string; sessionId: string; imageBlob: Blob; capturedAt?: string },
  signal?: AbortSignal,
) {
  const form = new FormData()
  form.set('courseId', params.courseId)
  form.set('sessionId', params.sessionId)
  if (params.capturedAt) form.set('capturedAt', params.capturedAt)
  form.set('image', params.imageBlob, 'face.jpg')

  return kioskFetch<RecognitionResponse>('/recognitions', { method: 'POST', body: form }, signal)
}

export function confirmCheckIn(recognitionToken: string, idempotencyKey: string, signal?: AbortSignal) {
  return kioskFetch<CheckInResponse>('/check-ins', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ recognitionToken }),
  }, signal)
}
