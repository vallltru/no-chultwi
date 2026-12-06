import {
  IconArrowLeftLine, IconCalendarLine, IconCheckmarkLine, IconChevronDownLine,
  IconChevronLeftLine, IconChevronRightLine,
} from '@karrotmarket/react-monochrome-icon'
import {
  ActionButton, Badge, Box, Field, HStack, Icon, ResponsiveDialog, Select, Skeleton, Text, TextField, VStack,
} from '@seed-design/react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { addDays, formatLessonDate, formatSeoulTime, isCalendarDate, selectDefaultSession, todayInSeoul, weekAround, type DateRange } from './adminDates'
import { getCourses, getCourseSessions, type Course, type CourseSession } from './api/adminApi'
import { AdminFeedback } from './components/AdminFeedback'
import { SessionWorkspace } from './SessionWorkspace'
import { useAdminResource } from './useAdminResource'

type WorkspaceRoute = { courseId: string; sessionId: string; range: DateRange | null }

function readRoute(): WorkspaceRoute {
  const params = new URLSearchParams(window.location.search)
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  return {
    courseId: params.get('course') ?? '',
    sessionId: params.get('session') ?? '',
    range: isCalendarDate(from) && isCalendarDate(to) && from <= to ? { from, to } : null,
  }
}

function useWorkspaceRoute() {
  const [route, setRoute] = useState(readRoute)

  useEffect(() => {
    function onPopState() {
      setRoute(readRoute())
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function navigate(next: WorkspaceRoute) {
    const url = new URL(window.location.href)
    for (const key of ['course', 'session', 'from', 'to']) url.searchParams.delete(key)
    if (next.courseId) url.searchParams.set('course', next.courseId)
    if (next.sessionId) url.searchParams.set('session', next.sessionId)
    if (next.range) {
      url.searchParams.set('from', next.range.from)
      url.searchParams.set('to', next.range.to)
    }
    if (url.href !== window.location.href) history.pushState(null, '', url)
    setRoute(next)
  }

  return { route, navigate }
}

function CoursePicker({ courses, course, onChange }: {
  courses: Course[]
  course?: Course
  onChange: (courseId: string) => void
}) {
  return (
    <Field.Root className="admin-course-picker">
      <Field.Label>강의</Field.Label>
      <Select.Root
        value={course ? [course.courseId] : []}
        onValueChange={(value) => { if (value[0]) onChange(value[0]) }}
      >
        <Select.Trigger className="admin-course-picker__trigger">
          <Select.PrefixIcon fallback={<IconCalendarLine />} />
          <Select.Value />
          <Select.Placeholder>강의를 선택해 주세요</Select.Placeholder>
          <Select.SuffixIcon svg={<IconChevronDownLine />} />
        </Select.Trigger>
        <Select.Positioner>
          <Select.Content>
            <Select.ScrollArea>
              {courses.map(({ courseId, name, courseCode }) => (
                <Select.Item key={courseId} value={courseId} label={name}>
                  <Select.ItemBody>
                    <Select.ItemLabel>{name}</Select.ItemLabel>
                    {name !== courseId && <Select.ItemDescription>{courseId || courseCode}</Select.ItemDescription>}
                  </Select.ItemBody>
                  <Select.ItemIndicator selected={<IconCheckmarkLine />} />
                </Select.Item>
              ))}
            </Select.ScrollArea>
          </Select.Content>
        </Select.Positioner>
      </Select.Root>
    </Field.Root>
  )
}

function PeriodDialog({ initialRange, onClose, onApply }: {
  initialRange: DateRange
  onClose: () => void
  onApply: (range: DateRange) => void
}) {
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [error, setError] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const start = from.trim()
    const end = to.trim()
    if (!isCalendarDate(start) || !isCalendarDate(end)) {
      setError('시작일과 종료일을 YYYY-MM-DD 형식의 날짜로 입력해 주세요.')
      return
    }
    if (start > end) {
      setError('종료일은 시작일과 같거나 이후여야 합니다.')
      return
    }
    onApply({ from: start, to: end })
  }

  return (
    <ResponsiveDialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <ResponsiveDialog.Positioner>
        <ResponsiveDialog.Backdrop />
        <ResponsiveDialog.Content>
          <ResponsiveDialog.Header>
            <ResponsiveDialog.Title>조회 기간 설정</ResponsiveDialog.Title>
            <ResponsiveDialog.Description>시작일과 종료일을 YYYY-MM-DD 형식으로 입력하세요.</ResponsiveDialog.Description>
          </ResponsiveDialog.Header>
          <Box asChild>
          <form onSubmit={submit}>
            <ResponsiveDialog.Body>
              <VStack gap="x3">
                <Field.Root required className="admin-field">
                  <Field.Label>시작일</Field.Label>
                  <TextField.Root>
                    <TextField.Input name="from" placeholder="YYYY-MM-DD" maxLength={10}
                      value={from} onChange={(event) => { setFrom(event.currentTarget.value); setError('') }} />
                  </TextField.Root>
                </Field.Root>
                <Field.Root required className="admin-field">
                  <Field.Label>종료일</Field.Label>
                  <TextField.Root>
                    <TextField.Input name="to" placeholder="YYYY-MM-DD" maxLength={10}
                      value={to} onChange={(event) => { setTo(event.currentTarget.value); setError('') }} />
                  </TextField.Root>
                </Field.Root>
                {error && <Text role="alert" textStyle="t3Medium" color="fg.critical">{error}</Text>}
              </VStack>
            </ResponsiveDialog.Body>
            <ResponsiveDialog.Footer>
              <HStack gap="x2" justify="flex-end">
                <ActionButton type="button" variant="neutralWeak" onClick={onClose}>취소</ActionButton>
                <ActionButton type="submit" variant="brandSolid">조회</ActionButton>
              </HStack>
            </ResponsiveDialog.Footer>
          </form>
          </Box>
        </ResponsiveDialog.Content>
      </ResponsiveDialog.Positioner>
    </ResponsiveDialog.Root>
  )
}

function SessionList({ sessions, selected, today, onSelect }: {
  sessions: CourseSession[]
  selected?: CourseSession
  today: string
  onSelect: (session: CourseSession) => void
}) {
  return (
    <VStack as="ul" className="admin-session-list" gap="x1" aria-label="차시 목록">
      {sessions.map((session) => {
        const active = selected?.sessionId === session.sessionId
        return (
          <Box as="li" key={session.sessionId}>
            <ActionButton type="button" variant="ghost" className="admin-session-list__action"
              data-selected={active || undefined} aria-current={active ? 'true' : undefined}
              onClick={() => onSelect(session)}>
              <VStack gap="x1" className="admin-session-list__labels">
                <HStack gap="x2" align="center" className="admin-session-list__title">
                  <Text textStyle="t4Bold">{formatLessonDate(session.date)}</Text>
                  {session.date === today && <Badge tone="brand" variant="weak">오늘</Badge>}
                </HStack>
                <Text textStyle="t3Regular" color="fg.neutralMuted">{session.week}주차 · {session.sessionNumber}차시</Text>
                <Text textStyle="t2Regular" color="fg.neutralMuted">
                  {formatSeoulTime(session.openAt)} – {formatSeoulTime(session.closeAt)}
                </Text>
              </VStack>
              <Icon svg={<IconChevronRightLine />} size="x4" color={active ? 'fg.brand' : 'fg.neutralSubtle'} />
            </ActionButton>
          </Box>
        )
      })}
    </VStack>
  )
}

export function AdminWorkspace({ accessToken, onUnauthorized }: {
  accessToken: string
  onUnauthorized: () => void
}) {
  const { route, navigate } = useWorkspaceRoute()
  const [periodOpen, setPeriodOpen] = useState(false)
  const periodTrigger = useRef<HTMLButtonElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const sessionsHeading = useRef<HTMLDivElement>(null)
  const serverClock = useRef<{ time: number; received: number } | null>(null)
  const readCourses = useCallback((signal: AbortSignal) => getCourses(accessToken, signal), [accessToken])
  const courses = useAdminResource('courses', readCourses, onUnauthorized)
  const course = route.courseId ? courses.data?.find((item) => item.courseId === route.courseId) : courses.data?.[0]
  const courseId = course?.courseId
  const from = route.range?.from
  const to = route.range?.to
  const readSessions = useCallback(
    (signal: AbortSignal) => courseId ? getCourseSessions(accessToken, courseId, { from, to }, signal) : Promise.resolve([]),
    [accessToken, courseId, from, to],
  )
  const sessions = useAdminResource(courseId ? JSON.stringify([courseId, from, to]) : null, readSessions, onUnauthorized)
  const clock = serverClock.current
  const now = clock ? clock.time + performance.now() - clock.received : Date.now()
  const today = todayInSeoul(now)
  const range = route.range ?? weekAround(today)
  const selected = route.sessionId
    ? sessions.data?.find((session) => session.sessionId === route.sessionId)
    : sessions.data && selectDefaultSession(sessions.data, now)
  const missingSession = Boolean(route.sessionId && sessions.data && !selected)
  const missingCourse = Boolean(route.courseId && courses.data && !course)

  const updateClock = useCallback((serverTime: string, received: number) => {
    serverClock.current = { time: Date.parse(serverTime), received }
  }, [])

  function changePeriod(next: DateRange | null) {
    navigate({ courseId: courseId ?? '', range: next, sessionId: '' })
  }

  function moveWeek(direction: -1 | 1) {
    const adjacent = addDays(range.from, direction * 7)
    if (isCalendarDate(adjacent)) {
      const next = weekAround(adjacent)
      if (isCalendarDate(next.from) && isCalendarDate(next.to)) changePeriod(next)
    }
  }

  function closePeriod() {
    setPeriodOpen(false)
    requestAnimationFrame(() => periodTrigger.current?.focus())
  }

  function openSession(session: CourseSession) {
    navigate({ ...route, courseId: courseId ?? '', sessionId: session.sessionId })
    if (window.matchMedia('(max-width: 800px)').matches) {
      requestAnimationFrame(() => details.current?.focus())
    }
  }

  function backToSessions() {
    navigate({ ...route, sessionId: '' })
    requestAnimationFrame(() => sessionsHeading.current?.focus())
  }

  return (
    <Box as="main" className="admin-main" aria-labelledby="admin-title">
      <HStack className="admin-main__heading" gap="x4" justify="space-between" align="flex-end">
        <Text as="h1" id="admin-title" textStyle="t9Bold">출결 관리</Text>
        {Boolean(courses.data?.length) && (
          <CoursePicker courses={courses.data ?? []} course={course}
            onChange={(nextCourse) => navigate({ ...route, courseId: nextCourse, sessionId: '' })} />
        )}
      </HStack>

      {courses.error && <AdminFeedback error={courses.error} onRetry={() => void courses.refresh()} />}
      {courses.pending && !courses.data && <Skeleton height="x12" width="full" aria-label="강의 목록을 불러오는 중" />}
      {courses.data?.length === 0 && <WorkspaceEmpty title="등록된 강의가 없습니다" description="수강생 또는 차시가 등록된 강의가 여기에 표시됩니다." />}
      {missingCourse && <WorkspaceEmpty title="선택한 강의를 찾을 수 없습니다" description="강의 목록에서 확인할 강의를 선택해 주세요." />}

      {course && (
        <Box className={route.sessionId ? 'admin-workspace admin-workspace--detail' : 'admin-workspace'}>
          <VStack as="aside" className="admin-period" aria-labelledby="sessions-title" gap="x4">
            <Box ref={sessionsHeading} tabIndex={-1} className="admin-focus-target">
              <Text as="h2" id="sessions-title" textStyle="t6Bold">차시 목록</Text>
            </Box>

            <VStack gap="x2">
              <HStack className="admin-period__range" justify="space-between" align="center" gap="x1">
                <ActionButton type="button" variant="ghost" layout="iconOnly" size="small" aria-label="이전 주" onClick={() => moveWeek(-1)}>
                  <Icon svg={<IconChevronLeftLine />} />
                </ActionButton>
                <Text as="p" textStyle="t3Bold" aria-live="polite" className="admin-period__range-label">
                  {range.from} ~ {range.to}
                </Text>
                <ActionButton type="button" variant="ghost" layout="iconOnly" size="small" aria-label="다음 주" onClick={() => moveWeek(1)}>
                  <Icon svg={<IconChevronRightLine />} />
                </ActionButton>
              </HStack>
              <HStack gap="x2">
                <ActionButton type="button" size="small" variant="neutralWeak" className="admin-period__button"
                  aria-pressed={!route.range} onClick={() => changePeriod(null)}>이번 주</ActionButton>
                <ActionButton ref={periodTrigger} type="button" size="small" variant="neutralWeak" className="admin-period__button"
                  onClick={() => setPeriodOpen(true)}>
                  <Icon svg={<IconCalendarLine />} />
                  기간 설정
                </ActionButton>
              </HStack>
            </VStack>

            {sessions.error && <AdminFeedback error={sessions.error} onRetry={() => void sessions.refresh()} />}
            {sessions.pending && !sessions.data && (
              <VStack gap="x2" aria-label="차시 목록을 불러오는 중" aria-busy="true">
                <Skeleton width="full" height="x12" />
                <Skeleton width="full" height="x12" />
              </VStack>
            )}
            {sessions.data?.length === 0 && (
              <Text as="p" textStyle="t3Regular" color="fg.neutralMuted" className="admin-period__empty">
                이 기간에 등록된 차시가 없습니다.
              </Text>
            )}
            {sessions.data && (
              <SessionList sessions={sessions.data} selected={selected || undefined} today={today} onSelect={openSession} />
            )}
          </VStack>

          <Box ref={details} tabIndex={-1} className="admin-workspace__detail admin-focus-target">
            {route.sessionId && (
              <Box className="admin-workspace__back">
                <ActionButton type="button" variant="ghost" size="small" onClick={backToSessions}>
                  <Icon svg={<IconArrowLeftLine />} />
                  차시 목록
                </ActionButton>
              </Box>
            )}
            {selected && (
              <SessionWorkspace key={selected.sessionId} session={selected} courseName={course.name} accessToken={accessToken}
                onUnauthorized={onUnauthorized} onServerTime={updateClock} onSessionMissing={() => void sessions.refresh()} />
            )}
            {missingSession && (
              <WorkspaceEmpty title="선택한 차시를 찾을 수 없습니다" description="조회 기간을 확인하거나 다른 차시를 선택해 주세요."
                action={<ActionButton type="button" variant="neutralWeak" onClick={backToSessions}>차시 목록으로</ActionButton>} />
            )}
            {!selected && !missingSession && (
              sessions.pending
                ? <Skeleton height="x16" width="full" aria-label="차시 정보를 불러오는 중" />
                : <WorkspaceEmpty title="출결을 확인할 차시를 선택하세요" description="조회 기간을 바꿔 등록된 차시를 찾아볼 수 있습니다." />
            )}
          </Box>
        </Box>
      )}

      {periodOpen && (
        <PeriodDialog initialRange={range} onClose={closePeriod} onApply={(next) => { changePeriod(next); closePeriod() }} />
      )}
    </Box>
  )
}

function WorkspaceEmpty({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <VStack className="admin-empty" align="center" justify="center" gap="x2">
      <Box className="admin-empty__icon"><Icon svg={<IconCalendarLine />} size="x6" color="fg.neutralMuted" /></Box>
      <Text as="h2" textStyle="t5Bold">{title}</Text>
      <Text as="p" textStyle="t3Regular" color="fg.neutralMuted">{description}</Text>
      {action}
    </VStack>
  )
}
