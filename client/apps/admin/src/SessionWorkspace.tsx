import { IconCheckmarkCircleFill } from '@karrotmarket/react-monochrome-icon'
import { Box, Snackbar, useSnackbarAdapter } from '@seed-design/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { formatLessonDate } from './adminDates'
import {
  AdminApiError, getSessionAttendances, patchStudentAttendance,
  type AttendanceCorrection, type AttendanceItem, type AttendanceStatus, type AttendanceSummary, type CourseSession,
} from './api/adminApi'
import { AttendanceDetail } from './components/AttendanceDetail'
import { CorrectionDialog, type AttendanceCorrectionProblem } from './components/CorrectionDialog'
import { describeAdminError, useAdminResource } from './useAdminResource'

const pageSize = 20
const refreshInterval = 20_000

const statusLabels = {
  PRESENT: '출석',
  LATE: '지각',
  PENDING: '대기',
  ABSENT: '결석',
} satisfies Record<AttendanceStatus, string>

function sameAttendance(before: AttendanceItem, current: AttendanceItem) {
  return before.status === current.status && before.source === current.source
    && before.checkedInAt === current.checkedInAt && before.updatedAt === current.updatedAt
}

async function findCurrentStudent(
  token: string,
  sessionId: string,
  student: AttendanceItem,
  signal: AbortSignal,
) {
  let page = 0
  // Partial student-number search can also match another student's number or name.
  for (;;) {
    const result = await getSessionAttendances(token, sessionId, { query: student.studentNumber, page, size: 100 }, signal)
    const match = result.items.find((item) => item.studentId === student.studentId)
    if (match) return match
    page += 1
    if (page * result.size >= result.totalElements || !result.items.length) return null
  }
}

export function SessionWorkspace({ session, courseName, accessToken, onUnauthorized, onServerTime, onSessionMissing }: {
  session: CourseSession
  courseName: string
  accessToken: string
  onUnauthorized: () => void
  onServerTime: (serverTime: string, receivedAt: number) => void
  onSessionMissing: () => void
}) {
  const { sessionId } = session
  const [query, setQuery] = useState('')
  const [settledQuery, setSettledQuery] = useState('')
  const [filter, setFilter] = useState<AttendanceStatus | ''>('')
  const [page, setPage] = useState(0)
  const [snapshot, setSnapshot] = useState<{ summary: AttendanceSummary; serverTime: string; receivedAt: number } | null>(null)
  const [editing, setEditing] = useState<AttendanceItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<AttendanceCorrectionProblem | null>(null)
  const correctionRequest = useRef<AbortController | null>(null)
  const dialogTrigger = useRef<HTMLElement | null>(null)
  const detail = useRef<HTMLDivElement>(null)
  const snackbar = useSnackbarAdapter()
  const queryPending = query.trim() !== settledQuery

  useEffect(() => {
    if (!queryPending) return
    const timeout = window.setTimeout(() => setSettledQuery(query.trim()), 250)
    return () => window.clearTimeout(timeout)
  }, [query, queryPending])

  const readAttendances = useCallback(
    (signal: AbortSignal) => getSessionAttendances(accessToken, sessionId, {
      query: settledQuery, status: filter || undefined, page, size: pageSize,
    }, signal),
    [accessToken, filter, page, sessionId, settledQuery],
  )
  const attendanceKey = queryPending ? null : JSON.stringify([sessionId, settledQuery, filter, page])
  const { data, pending, error, refresh, receivedAt } = useAdminResource(attendanceKey, readAttendances, onUnauthorized)

  useEffect(() => {
    if (!data) return
    setSnapshot({ summary: data.summary, serverTime: data.serverTime, receivedAt })
    onServerTime(data.serverTime, receivedAt)
    const lastPage = Math.max(0, Math.ceil(data.totalElements / data.size) - 1)
    if (page > lastPage) setPage(lastPage)
  }, [data, onServerTime, page, receivedAt])

  useEffect(() => {
    if (!snapshot || pending || editing || queryPending || error?.status === 403 || error?.status === 404) return

    let timer: number | undefined
    function updateSchedule() {
      window.clearTimeout(timer)
      if (!snapshot || document.visibilityState === 'hidden') return
      const now = Date.parse(snapshot.serverTime) + performance.now() - snapshot.receivedAt
      const open = Date.parse(session.openAt)
      const late = Date.parse(session.lateFrom)
      const close = Date.parse(session.closeAt)
      const boundary = [open, late, close].find((time) => time > now)
      const delay = now >= open && now < close
        ? Math.min(refreshInterval, boundary === undefined ? refreshInterval : boundary - now + 10)
        : boundary === undefined ? null : boundary - now + 10
      if (delay !== null && delay < 2_147_000_000) timer = window.setTimeout(() => void refresh(), delay)
    }
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') void refresh()
      else window.clearTimeout(timer)
    }

    updateSchedule()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [editing, error?.status, pending, queryPending, refresh, session.openAt, session.lateFrom, session.closeAt, snapshot])

  useEffect(() => () => correctionRequest.current?.abort(), [])

  function closeDialog(focusDetail = false) {
    setEditing(null)
    setProblem(null)
    requestAnimationFrame(() => {
      const trigger = dialogTrigger.current
      if (!focusDetail && trigger?.isConnected && !trigger.matches(':disabled')) trigger.focus()
      else detail.current?.focus()
    })
  }

  function openCorrection(student: AttendanceItem) {
    if (!data || error || queryPending || saving || editing) return
    dialogTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setProblem(null)
    setEditing(student)
  }

  async function correctAttendance(correction: AttendanceCorrection) {
    if (!editing || correctionRequest.current) return

    const controller = new AbortController()
    correctionRequest.current = controller
    setProblem(null)
    setSaving(true)
    let patchStarted = false

    try {
      const latest = await findCurrentStudent(accessToken, sessionId, editing, controller.signal)
      if (controller.signal.aborted) return
      if (!latest || !sameAttendance(editing, latest)) {
        setProblem({
          message: latest
            ? `이 학생의 상태가 ${statusLabels[latest.status]} 상태로 갱신되었습니다. 창을 닫고 최신 기록에서 다시 정정해 주세요.`
            : '이 차시의 최신 목록에서 학생을 찾을 수 없습니다. 창을 닫고 목록을 확인해 주세요.',
          resultUnknown: true,
        })
        await refresh()
        return
      }

      patchStarted = true
      const updated = await patchStudentAttendance(accessToken, sessionId, editing.studentId, correction, controller.signal)
      if (controller.signal.aborted) return
      closeDialog(true)
      snackbar.create({
        render: () => (
          <Snackbar.Root>
            <Snackbar.Content>
              <Snackbar.PrefixIcon svg={<IconCheckmarkCircleFill />} />
              <Snackbar.Message>{updated.name} 학생의 상태를 {statusLabels[updated.status]}으로 정정했습니다.</Snackbar.Message>
            </Snackbar.Content>
          </Snackbar.Root>
        ),
      })
      await refresh()
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof AdminApiError && cause.status === 401) {
        onUnauthorized()
        return
      }

      const failure = describeAdminError(cause, '정정을 저장할 수 없습니다. 다시 시도해 주세요.')
      const conflict = failure.status === 409 || failure.status === 404
      const unknown = patchStarted && (!(cause instanceof AdminApiError)
        || cause.code === 'NETWORK_ERROR' || cause.code === 'INVALID_RESPONSE' || (cause.status ?? 0) >= 500)

      if (conflict || unknown) {
        setProblem({
          message: conflict
            ? '차시 또는 학생 기록이 변경되었습니다. 창을 닫고 최신 출결을 확인해 주세요.'
            : '서버의 저장 응답을 확인하지 못했습니다. 창을 닫고 최신 출결을 확인해 주세요.',
          requestId: failure.requestId,
          resultUnknown: true,
        })
        await refresh()
      } else {
        const validation = cause instanceof AdminApiError && (cause.fieldErrors.reason || cause.fieldErrors.status)
        setProblem({ message: validation || failure.message, requestId: failure.requestId })
      }
    } finally {
      if (correctionRequest.current === controller) correctionRequest.current = null
      if (!controller.signal.aborted) setSaving(false)
    }
  }

  const outOfRange = Boolean(data && page > Math.max(0, Math.ceil(data.totalElements / data.size) - 1))
  const detailStatus = error ? 'error' : queryPending || outOfRange || (!data && pending) ? 'loading' : 'success'

  return (
    <Box ref={detail} tabIndex={-1} className="admin-focus-target">
      <AttendanceDetail session={session} attendance={data} summaryFallback={snapshot?.summary}
        serverTime={data?.serverTime ?? snapshot?.serverTime} status={detailStatus} error={error}
        query={query} filter={filter} page={page} refreshing={Boolean(data && pending)}
        correctionDisabled={saving} onCorrect={openCorrection}
        onQueryChange={(value) => { setQuery(value); setPage(0) }}
        onFilterChange={(value) => { setFilter(value); setPage(0) }}
        onPageChange={setPage}
        onRefresh={error?.status === 404 ? onSessionMissing : () => void refresh()} />
      <CorrectionDialog student={editing} courseName={courseName}
        sessionLabel={`${formatLessonDate(session.date)} · ${session.week}주차 ${session.sessionNumber}차시`}
        saving={saving} error={problem} onClose={() => closeDialog(Boolean(problem?.resultUnknown))}
        onSubmit={correctAttendance} />
    </Box>
  )
}
