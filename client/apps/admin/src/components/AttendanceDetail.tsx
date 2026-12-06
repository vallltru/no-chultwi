import {
  IconArrowClockwiseCircularLine,
  IconCheckmarkLine,
  IconChevronDownLine,
  IconChevronLeftLine,
  IconChevronRightLine,
  IconMagnifyingglassLine,
  IconPencilLine,
  IconPerson2Line,
} from '@karrotmarket/react-monochrome-icon'
import {
  ActionButton,
  Badge,
  Box,
  HStack,
  Icon,
  List,
  PageBanner,
  PrefixIcon,
  Select,
  Skeleton,
  SuffixIcon,
  Text,
  TextField,
  VStack,
} from '@seed-design/react'
import { formatSeoulTime, todayInSeoul } from '../adminDates'
import type {
  AttendanceItem,
  AttendanceList,
  AttendanceSource,
  AttendanceStatus,
  AttendanceSummary,
  CourseSession,
} from '../api/adminApi'
import './AttendanceDetail.css'

type StatusFilter = AttendanceStatus | ''

interface AttendanceDetailProps {
  session: CourseSession
  attendance: AttendanceList | null
  summaryFallback?: AttendanceSummary
  status: 'idle' | 'loading' | 'success' | 'error'
  error?: {
    message: string
    requestId?: string | null
    status?: number | null
    kind?: 'missing' | 'forbidden'
  } | null
  query: string
  filter: StatusFilter
  page: number
  serverTime?: string
  refreshing?: boolean
  correctionDisabled?: boolean
  onQueryChange: (query: string) => void
  onFilterChange: (status: StatusFilter) => void
  onPageChange: (page: number) => void
  onRefresh: () => void
  onCorrect: (student: AttendanceItem) => void
}

const timeZone = 'Asia/Seoul'
const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
})
const secondFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const numberFormatter = new Intl.NumberFormat('ko-KR')

const statusVisuals = {
  PRESENT: { label: '출석', tone: 'positive' },
  LATE: { label: '지각', tone: 'warning' },
  PENDING: { label: '대기', tone: 'neutral' },
  ABSENT: { label: '결석', tone: 'critical' },
} as const satisfies Record<AttendanceStatus, { label: string; tone: string }>

const sourceLabels = {
  FACE: '얼굴 출석',
  ADMIN: '관리자 정정',
  AUTO: '자동 판정',
} satisfies Record<AttendanceSource, string>

const statusOptions: ReadonlyArray<AttendanceStatus | 'all'> = [
  'all',
  'PRESENT',
  'LATE',
  'PENDING',
  'ABSENT',
]

const summaryItems = [
  { key: 'total', label: '전체 수강생', color: 'fg.neutral' },
  { key: 'present', label: '출석', color: 'fg.positive' },
  { key: 'late', label: '지각', color: 'fg.warning' },
  { key: 'pending', label: '대기', color: 'fg.neutralMuted' },
  { key: 'absent', label: '결석', color: 'fg.critical' },
] as const satisfies ReadonlyArray<{ key: keyof AttendanceSummary; label: string; color: string }>

const columns = ['학생', '상태', '최초 체크인', '기록 방식', '정정 시각', '정정']

function getPhase(session: CourseSession, serverTime?: string) {
  if (!serverTime) return null

  const now = Date.parse(serverTime)
  if (now < Date.parse(session.openAt)) return { label: '시작 전', tone: 'neutral' } as const
  if (now >= Date.parse(session.closeAt)) return { label: '마감', tone: 'neutral' } as const
  if (now >= Date.parse(session.lateFrom)) return { label: '지각 접수 중', tone: 'warning' } as const
  return { label: '출석 진행 중', tone: 'positive' } as const
}

function AttendanceTime({ value, sessionDate }: { value: string | null; sessionDate: string }) {
  if (!value) {
    return <Text as="span" textStyle="t3Regular" color="fg.neutralMuted">기록 없음</Text>
  }

  const time = new Date(value)
  const dateLabel = todayInSeoul(time.getTime())

  return (
    <Box as="time" className="attendance-detail__timestamp" {...{ dateTime: value }}>
      {dateLabel !== sessionDate && <Text as="span" textStyle="t2Regular" color="fg.neutralMuted">{dateLabel}</Text>}
      <Text as="span" textStyle="t3Regular">{secondFormatter.format(time)}</Text>
    </Box>
  )
}

function AttendanceRows({ items, sessionDate, correctionDisabled, onCorrect }: {
  items: AttendanceItem[]
  sessionDate: string
  correctionDisabled: boolean
  onCorrect: (student: AttendanceItem) => void
}) {
  function correctButton(student: AttendanceItem) {
    return (
      <ActionButton
        type="button"
        size="small"
        variant="neutralOutline"
        aria-label={`${student.name} (${student.studentNumber}) 출결 정정`}
        disabled={correctionDisabled}
        onClick={() => onCorrect(student)}
      >
        <PrefixIcon svg={<IconPencilLine />} />
        정정
      </ActionButton>
    )
  }

  function studentStatus(student: AttendanceItem) {
    const { tone, label } = statusVisuals[student.status]
    return <Badge variant="weak" tone={tone}>{label}</Badge>
  }

  return (
    <>
      <Box as="table" className="attendance-detail__table" aria-label="학생 출결 목록">
        <Box as="thead">
          <Box as="tr">
            {columns.map((column) => (
              <Box as="th" key={column} {...{ scope: 'col' }}>
                <Text as="span" textStyle="t3Bold" color="fg.neutralMuted">{column}</Text>
              </Box>
            ))}
          </Box>
        </Box>
        <Box as="tbody">
          {items.map((student) => (
            <Box as="tr" key={student.studentId}>
              <Box as="th" {...{ scope: 'row' }}>
                <VStack gap="x1">
                  <Text as="span" textStyle="t4Bold">{student.name}</Text>
                  <Text as="span" textStyle="t3Regular" color="fg.neutralMuted">{student.studentNumber}</Text>
                </VStack>
              </Box>
              <Box as="td">{studentStatus(student)}</Box>
              <Box as="td"><AttendanceTime value={student.checkedInAt} sessionDate={sessionDate} /></Box>
              <Box as="td"><Text as="span" textStyle="t3Regular">{sourceLabels[student.source]}</Text></Box>
              <Box as="td"><AttendanceTime value={student.updatedAt} sessionDate={sessionDate} /></Box>
              <Box as="td">{correctButton(student)}</Box>
            </Box>
          ))}
        </Box>
      </Box>

      <List.Root className="attendance-detail__mobile-list" aria-label="학생 출결 목록">
        {items.map((student) => (
          <List.Item key={student.studentId} className="attendance-detail__mobile-row">
            <List.Content>
              <HStack justify="space-between" align="flex-start" gap="x3">
                <VStack gap="x1">
                  <List.Title>{student.name}</List.Title>
                  <List.Detail>{student.studentNumber}</List.Detail>
                </VStack>
                <HStack gap="x2">
                  {studentStatus(student)}
                  {correctButton(student)}
                </HStack>
              </HStack>
              <Box as="dl" className="attendance-detail__mobile-fields">
                <Box>
                  <Text as="dt" textStyle="t2Regular" color="fg.neutralMuted">최초 체크인</Text>
                  <Box as="dd"><AttendanceTime value={student.checkedInAt} sessionDate={sessionDate} /></Box>
                </Box>
                <Box>
                  <Text as="dt" textStyle="t2Regular" color="fg.neutralMuted">기록 방식</Text>
                  <Text as="dd" textStyle="t3Regular">{sourceLabels[student.source]}</Text>
                </Box>
                <Box>
                  <Text as="dt" textStyle="t2Regular" color="fg.neutralMuted">정정 시각</Text>
                  <Box as="dd"><AttendanceTime value={student.updatedAt} sessionDate={sessionDate} /></Box>
                </Box>
              </Box>
            </List.Content>
          </List.Item>
        ))}
      </List.Root>
    </>
  )
}

export function AttendanceDetail({
  session,
  attendance: previousAttendance,
  summaryFallback,
  status,
  error,
  query,
  filter,
  page,
  serverTime,
  refreshing = false,
  correctionDisabled = false,
  onQueryChange,
  onFilterChange,
  onPageChange,
  onRefresh,
  onCorrect,
}: AttendanceDetailProps) {
  const sessionDate = new Date(`${session.date}T12:00:00+09:00`)
  const forbidden = error?.kind === 'forbidden' || error?.status === 403
  const missing = error?.kind === 'missing' || error?.status === 404
  const canDisplayData = !forbidden && !missing
  const attendance = canDisplayData ? previousAttendance : null
  const phase = getPhase(session, serverTime ?? attendance?.serverTime)
  const summary = canDisplayData ? attendance?.summary ?? summaryFallback : undefined
  const pageCount = attendance ? Math.ceil(attendance.totalElements / attendance.size) : 0
  const loading = status === 'idle' || status === 'loading'
  const outOfRange = Boolean(attendance && page >= Math.max(1, pageCount))
  const showingResults = Boolean(attendance && !loading && !outOfRange)
  const hasFilters = Boolean(query.trim() || filter)
  const canUsePreviousResults = Boolean(summary && status === 'error')

  function resetFilters() {
    onQueryChange('')
    onFilterChange('')
  }

  return (
    <Box as="section" className="attendance-detail" aria-labelledby="attendance-session-title">
      <VStack gap="x5">
        <VStack className="attendance-detail__panel attendance-detail__overview" gap="x5">
          <HStack className="attendance-detail__overview-header" justify="space-between" align="flex-start" gap="x3">
            <VStack gap="x1">
              <Text textStyle="t3Regular" color="fg.neutralMuted">{dateFormatter.format(sessionDate)}</Text>
              <HStack gap="x2" wrap="wrap">
                <Text as="h2" id="attendance-session-title" textStyle="t7Bold">
                  {session.week}주차 {session.sessionNumber}차시
                </Text>
                {phase && <Badge variant="weak" tone={phase.tone}>{phase.label}</Badge>}
              </HStack>
            </VStack>
            <ActionButton
              type="button"
              size="small"
              variant="neutralOutline"
              disabled={loading || refreshing}
              onClick={onRefresh}
            >
              <PrefixIcon svg={<IconArrowClockwiseCircularLine />} />
              {refreshing ? '갱신 중' : '새로고침'}
            </ActionButton>
          </HStack>
          <Box as="dl" className="attendance-detail__schedule">
            {[
              { label: '출석 시작', value: session.openAt },
              { label: '지각 시작', value: session.lateFrom },
              { label: '출석 마감', value: session.closeAt },
            ].map(({ label, value }) => (
              <Box key={label}>
                <Text as="dt" textStyle="t3Regular" color="fg.neutralMuted">{label}</Text>
                <Text as="dd" textStyle="t5Bold">{formatSeoulTime(value)}</Text>
              </Box>
            ))}
          </Box>
        </VStack>

        {(summary || loading) && (
          <Box as="dl" className="attendance-detail__summary" aria-label="차시 출결 집계">
            {summaryItems.map(({ key, label, color }) => (
              <Box key={key} className="attendance-detail__summary-item" data-summary={key}>
                <Text as="dt" textStyle="t3Regular" color="fg.neutralMuted">{label}</Text>
                <Box as="dd" className="attendance-detail__summary-value">
                  {summary ? (
                    <Text as="span" textStyle="t7Bold" color={color}>
                      {numberFormatter.format(summary[key])}
                    </Text>
                  ) : (
                    <Skeleton width="x8" height="x6" />
                  )}
                </Box>
              </Box>
            ))}
          </Box>
        )}

        {status === 'error' && error && (
          <PageBanner.Root tone={canUsePreviousResults ? 'warning' : 'critical'} role="alert">
            <PageBanner.Content>
              <PageBanner.Body>
                <PageBanner.Title>
                  {canUsePreviousResults ? '최신 출결을 가져오지 못했습니다' : '출결을 조회하지 못했습니다'}
                </PageBanner.Title>
                <PageBanner.Description>
                  {canUsePreviousResults && (
                    attendance ? '이전 조회 결과를 표시하고 있습니다. ' : '이전 집계를 표시하고 있습니다. '
                  )}
                  {error.message}
                  {error.requestId ? ` (요청 ID ${error.requestId})` : ''}
                </PageBanner.Description>
              </PageBanner.Body>
            </PageBanner.Content>
          </PageBanner.Root>
        )}

        <Box as="section" aria-labelledby="attendance-students-title" className="attendance-detail__panel">
          <VStack className="attendance-detail__roster-header" gap="x4">
            <HStack className="attendance-detail__roster-heading" justify="space-between" align="center" gap="x2">
              <HStack gap="x2" align="center">
                <Text as="h3" id="attendance-students-title" textStyle="t6Bold">학생 출결</Text>
                {showingResults && attendance && (
                  <Text as="span" textStyle="t4Bold" color="fg.brand" role="status">
                    {hasFilters ? '검색 결과 ' : ''}{numberFormatter.format(attendance.totalElements)}명
                  </Text>
                )}
              </HStack>
              {attendance && (
                <Text as="span" textStyle="t3Regular" color="fg.neutralMuted">
                  {secondFormatter.format(new Date(attendance.serverTime))} 조회
                </Text>
              )}
            </HStack>
            <HStack className="attendance-detail__filters" gap="x2" align="center">
              <Box className="attendance-detail__search">
                <TextField.Root size="medium">
                  <TextField.PrefixIcon svg={<IconMagnifyingglassLine />} />
                  <TextField.Input
                    aria-label="이름 또는 학번으로 학생 검색"
                    placeholder="이름 또는 학번 검색"
                    autoComplete="off"
                    value={query}
                    onChange={(event) => onQueryChange(event.currentTarget.value)}
                  />
                </TextField.Root>
              </Box>
              <Select.Root
                value={[filter || 'all']}
                onValueChange={(value) => {
                  const selected = statusOptions.find((option) => option === value[0])
                  onFilterChange(!selected || selected === 'all' ? '' : selected)
                }}
              >
                <Select.Trigger aria-label="출결 상태 필터" className="attendance-detail__status-filter">
                  <Select.Value />
                  <Select.SuffixIcon svg={<IconChevronDownLine />} />
                </Select.Trigger>
                <Select.Positioner>
                  <Select.Content aria-label="출결 상태">
                    <Select.ScrollArea>
                      {statusOptions.map((option) => {
                        const label = option === 'all' ? '전체 상태' : statusVisuals[option].label
                        return (
                          <Select.Item key={option} value={option} label={label}>
                            <Select.ItemBody><Select.ItemLabel>{label}</Select.ItemLabel></Select.ItemBody>
                            <Select.ItemIndicator selected={<IconCheckmarkLine />} />
                          </Select.Item>
                        )
                      })}
                    </Select.ScrollArea>
                  </Select.Content>
                </Select.Positioner>
              </Select.Root>
            </HStack>
          </VStack>

          <Box aria-busy={loading || outOfRange || refreshing}>
            {(loading || outOfRange) && (
              <VStack className="attendance-detail__skeleton" gap="x4" aria-label="학생 출결을 불러오는 중">
                {[1, 2, 3].map((row) => <Skeleton key={row} height="x10" width="100%" />)}
              </VStack>
            )}
            {showingResults && attendance && (
              attendance.items.length ? (
                <AttendanceRows
                  items={attendance.items}
                  sessionDate={session.date}
                  correctionDisabled={correctionDisabled || status === 'error'}
                  onCorrect={onCorrect}
                />
              ) : (
                <VStack className="attendance-detail__empty" align="center" gap="x2">
                  <Icon
                    svg={attendance.summary.total === 0 ? <IconPerson2Line /> : <IconMagnifyingglassLine />}
                    color="fg.neutralMuted"
                    size="x7"
                  />
                  <Text textStyle="t5Bold">
                    {attendance.summary.total === 0 ? '등록된 수강생이 없습니다' : '검색 결과가 없습니다'}
                  </Text>
                  {hasFilters && attendance.summary.total > 0 && (
                    <ActionButton type="button" size="small" variant="neutralOutline" onClick={resetFilters}>
                      검색 조건 초기화
                    </ActionButton>
                  )}
                </VStack>
              )
            )}
            {status === 'error' && !attendance && (
              <VStack className="attendance-detail__empty" align="center">
                <ActionButton type="button" size="small" variant="neutralOutline" onClick={onRefresh}>
                  {missing ? '차시 목록 다시 불러오기' : '다시 시도'}
                </ActionButton>
              </VStack>
            )}
          </Box>

          {showingResults && pageCount > 0 && (
            <HStack
              as="nav"
              aria-label="학생 출결 페이지"
              className="attendance-detail__pagination"
              justify="space-between"
              gap="x2"
            >
              <Text as="span" textStyle="t3Regular" color="fg.neutralMuted">
                {numberFormatter.format(page + 1)} / {numberFormatter.format(pageCount)} 페이지
              </Text>
              <HStack gap="x2">
                <ActionButton
                  type="button"
                  size="small"
                  variant="neutralOutline"
                  disabled={page === 0 || status === 'error'}
                  onClick={() => onPageChange(page - 1)}
                >
                  <PrefixIcon svg={<IconChevronLeftLine />} />
                  이전
                </ActionButton>
                <ActionButton
                  type="button"
                  size="small"
                  variant="neutralOutline"
                  disabled={page + 1 >= pageCount || status === 'error'}
                  onClick={() => onPageChange(page + 1)}
                >
                  다음
                  <SuffixIcon svg={<IconChevronRightLine />} />
                </ActionButton>
              </HStack>
            </HStack>
          )}
        </Box>
      </VStack>
    </Box>
  )
}
