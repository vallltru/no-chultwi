const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '')
const ADMIN_PATH = `${API_BASE}/api/v1/admin`
const REQUEST_TIMEOUT_MS = 30_000

export type AdminProfile = {
  id: number
  loginId: string
  name: string
  role: 'ROLE_ADMIN'
}

export type AdminSession = {
  tokenType: 'Bearer'
  accessToken: string
  expiresAt: string
  admin: AdminProfile
}

export type Course = {
  courseId: string
  courseCode: string
  name: string
}

export type CourseSession = {
  sessionId: string
  date: string
  week: number
  sessionNumber: number
  openAt: string
  lateFrom: string
  closeAt: string
}

export type SessionRange = { from?: string; to?: string }
export type CorrectableAttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT'
export type AttendanceStatus = CorrectableAttendanceStatus | 'PENDING'
export type AttendanceSource = 'FACE' | 'ADMIN' | 'AUTO'

export type AttendanceItem = {
  studentId: number
  name: string
  studentNumber: string
  status: AttendanceStatus
  source: AttendanceSource
  checkedInAt: string | null
  updatedAt: string | null
}

export type AttendanceSummary = {
  total: number
  present: number
  late: number
  pending: number
  absent: number
}

export type AttendanceList = {
  sessionId: string
  serverTime: string
  summary: AttendanceSummary
  items: AttendanceItem[]
  page: number
  size: number
  totalElements: number
}

export type AttendanceQuery = {
  query?: string
  status?: AttendanceStatus
  page?: number
  size?: number
}

export type AttendanceCorrection = { status: CorrectableAttendanceStatus; reason: string }

export class AdminApiError extends Error {
  readonly status: number | null
  readonly code: string
  readonly requestId: string
  readonly fieldErrors: Readonly<Record<string, string>>

  constructor(status: number | null, code: string, message: string, requestId: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.fieldErrors = fieldErrors
  }
}

type Guard<T> = (value: unknown) => value is T

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isAdminProfile(value: unknown): value is AdminProfile {
  return isRecord(value) && isCount(value.id) && typeof value.loginId === 'string'
    && typeof value.name === 'string' && value.role === 'ROLE_ADMIN'
}

function isAdminSession(value: unknown): value is AdminSession {
  return isRecord(value) && value.tokenType === 'Bearer'
    && typeof value.accessToken === 'string' && value.accessToken.length > 0
    && isTimestamp(value.expiresAt) && isAdminProfile(value.admin)
}

function isCourse(value: unknown): value is Course {
  return isRecord(value) && typeof value.courseId === 'string'
    && typeof value.courseCode === 'string' && typeof value.name === 'string'
}

function isCourseSession(value: unknown): value is CourseSession {
  return isRecord(value) && typeof value.sessionId === 'string'
    && typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date)
    && isCount(value.week) && isCount(value.sessionNumber)
    && isTimestamp(value.openAt) && isTimestamp(value.lateFrom) && isTimestamp(value.closeAt)
}

function isAttendanceItem(value: unknown): value is AttendanceItem {
  return isRecord(value) && isCount(value.studentId)
    && typeof value.name === 'string' && typeof value.studentNumber === 'string'
    && (value.status === 'PRESENT' || value.status === 'LATE' || value.status === 'PENDING' || value.status === 'ABSENT')
    && (value.source === 'FACE' || value.source === 'ADMIN' || value.source === 'AUTO')
    && (value.checkedInAt === null || isTimestamp(value.checkedInAt))
    && (value.updatedAt === null || isTimestamp(value.updatedAt))
}

function isAttendanceSummary(value: unknown): value is AttendanceSummary {
  return isRecord(value) && isCount(value.total) && isCount(value.present)
    && isCount(value.late) && isCount(value.pending) && isCount(value.absent)
}

function isAttendanceList(value: unknown): value is AttendanceList {
  return isRecord(value) && typeof value.sessionId === 'string' && isTimestamp(value.serverTime)
    && isAttendanceSummary(value.summary) && Array.isArray(value.items) && value.items.every(isAttendanceItem)
    && isCount(value.page) && isCount(value.size) && value.size > 0 && isCount(value.totalElements)
}

function arrayOf<T>(guard: Guard<T>): Guard<T[]> {
  return (value): value is T[] => Array.isArray(value) && value.every(guard)
}

function readFieldErrors(value: unknown) {
  if (!Array.isArray(value)) return {}
  return Object.fromEntries(value.flatMap((detail: unknown) => (
    isRecord(detail) && typeof detail.field === 'string' && typeof detail.reason === 'string'
      ? [[detail.field, detail.reason] as const]
      : []
  )))
}

function createRequestId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => (
    byte.toString(16).padStart(2, '0')
  )).join('')
}

async function adminFetch<T>(path: string, guard: Guard<T>, options: {
  accessToken?: string
  body?: object
  method?: 'POST' | 'PATCH'
  signal?: AbortSignal
}): Promise<T> {
  const { accessToken, body, method = 'GET', signal } = options
  const requestId = createRequestId()
  const headers = new Headers({ Accept: 'application/json', 'X-Request-Id': requestId })
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
  if (body) headers.set('Content-Type', 'application/json')

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  const fetchSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  let response: Response
  try {
    response = await fetch(`${ADMIN_PATH}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: fetchSignal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new AdminApiError(null, 'NETWORK_ERROR', '서버에 연결할 수 없습니다. 연결 상태를 확인해 주세요.', requestId)
  }

  const responseId = response.headers.get('X-Request-Id') || requestId
  const data: unknown = await response.json().catch((error: unknown) => {
    if (signal?.aborted) throw error
    return null
  })

  if (!response.ok) {
    const error = isRecord(data) ? data : {}
    throw new AdminApiError(
      response.status,
      typeof error.code === 'string' ? error.code : 'HTTP_ERROR',
      typeof error.message === 'string' ? error.message : '서버에서 요청을 처리하지 못했습니다.',
      typeof error.requestId === 'string' && error.requestId ? error.requestId : responseId,
      readFieldErrors(error.errors),
    )
  }

  if (!guard(data)) {
    throw new AdminApiError(response.status, 'INVALID_RESPONSE', '서버 응답을 확인할 수 없습니다.', responseId)
  }
  return data
}

function withQuery(path: string, fields: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  return params.size ? `${path}?${params}` : path
}

export function loginAdmin(loginId: string, password: string, signal?: AbortSignal) {
  return adminFetch('/auth/login', isAdminSession, { method: 'POST', body: { loginId: loginId.trim(), password }, signal })
}

export function getAdminProfile(accessToken: string, signal?: AbortSignal) {
  return adminFetch('/auth/me', isAdminProfile, { accessToken, signal })
}

export function getCourses(accessToken: string, signal?: AbortSignal) {
  return adminFetch('/courses', arrayOf(isCourse), { accessToken, signal })
}

export function getCourseSessions(accessToken: string, courseId: string, range: SessionRange = {}, signal?: AbortSignal) {
  const path = withQuery(`/courses/${encodeURIComponent(courseId)}/sessions`, { from: range.from, to: range.to })
  return adminFetch(path, arrayOf(isCourseSession), { accessToken, signal })
}

export function getSessionAttendances(accessToken: string, sessionId: string, query: AttendanceQuery = {}, signal?: AbortSignal) {
  const path = withQuery(`/sessions/${encodeURIComponent(sessionId)}/attendances`, {
    ...query,
    query: query.query?.trim(),
  })
  return adminFetch(path, isAttendanceList, { accessToken, signal })
}

export function patchStudentAttendance(
  accessToken: string,
  sessionId: string,
  studentId: number,
  body: AttendanceCorrection,
  signal?: AbortSignal,
) {
  const path = `/sessions/${encodeURIComponent(sessionId)}/attendances/${studentId}`
  return adminFetch(path, isAttendanceItem, { accessToken, method: 'PATCH', body, signal })
}
