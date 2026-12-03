import { useEffect, useRef, useState } from 'react'
import { useActivity, useFlow, type ActivityComponentType } from '@stackflow/react'
import {
  fetchCurrentSession,
  KioskApiError,
  readKioskCredentials,
  type CurrentSessionResponse,
} from '../api/kioskAttendance'
import { KioskSetupDialog } from '../components/KioskSetupDialog'
import { HomeScreen } from '../screens/HomeScreen'
import { KioskActivityFrame } from './KioskActivityFrame'

const SESSION_REFRESH_MS = 30_000
const buildingNames: Record<string, string> = { A: '가', B: '나', C: '다' }
const DEVICE_SETUP_CODES = new Set(['DEVICE_UNAUTHORIZED', 'DEVICE_NOT_CONFIGURED'])

function sessionIsOpen(data: CurrentSessionResponse, now: number) {
  return data.session !== null && now >= Date.parse(data.session.openAt) && now <= Date.parse(data.session.closeAt)
}

export const HomeActivity: ActivityComponentType<'Home'> = () => {
  const { isTop, transitionState } = useActivity()
  const { push } = useFlow()
  const isActive = isTop && transitionState === 'enter-done'
  const [deviceId, setDeviceId] = useState(() => readKioskCredentials()?.deviceId)
  const [showSetup, setShowSetup] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [snapshot, setSnapshot] = useState<{ data: CurrentSessionResponse; receivedAt: number } | null>(null)
  const [loadError, setLoadError] = useState<Error | null>(null)
  const startingRef = useRef(false)

  useEffect(() => {
    if (!isActive || !deviceId) return

    startingRef.current = false
    const controller = new AbortController()
    let timer: number | undefined

    async function loadSession() {
      let refreshAfter = SESSION_REFRESH_MS
      try {
        const data = await fetchCurrentSession(controller.signal)
        if (controller.signal.aborted) return
        const serverTime = Date.parse(data.serverTime)
        if (data.session) {
          const open = Date.parse(data.session.openAt)
          const close = Date.parse(data.session.closeAt)
          const boundary = serverTime < open ? open : close + 1
          if (boundary > serverTime) refreshAfter = Math.min(refreshAfter, boundary - serverTime)
        }
        setSnapshot({ data, receivedAt: performance.now() })
        setLoadError(null)
      } catch (error) {
        if (controller.signal.aborted) return
        setSnapshot(null)
        setLoadError(error instanceof Error ? error : new Error('현재 수업을 확인할 수 없어요.'))
        if (error instanceof KioskApiError && DEVICE_SETUP_CODES.has(error.code)) return
      }

      timer = window.setTimeout(loadSession, refreshAfter)
    }

    setSnapshot(null)
    setLoadError(null)
    void loadSession()

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [deviceId, isActive, refresh])

  function refreshSession() {
    setSnapshot(null)
    setLoadError(null)
    setRefresh((value) => value + 1)
  }

  function start() {
    if (!isActive || startingRef.current || !snapshot?.data.session) return
    const { data, receivedAt } = snapshot
    const serverTime = Date.parse(data.serverTime) + performance.now() - receivedAt
    if (!sessionIsOpen(data, serverTime)) {
      refreshSession()
      return
    }

    startingRef.current = true
    push('FaceRecognition', {
      courseId: data.course.courseId,
      sessionId: snapshot.data.session.sessionId,
      serverTimeOffset: String(Date.parse(data.serverTime) - receivedAt),
    })
  }

  const requiresSetup = !deviceId || (loadError instanceof KioskApiError && DEVICE_SETUP_CODES.has(loadError.code))
  const available = !!snapshot && sessionIsOpen(snapshot.data, Date.parse(snapshot.data.serverTime))
  const classroomName = deviceId?.match(/^kiosk-(\d+(?:-[A-C]?\d+)?)$/)?.[1]
    ?.replace(/-([ABC])/, (_, building: string) => `-${buildingNames[building]}`) ?? '단말기'
  const statusMessage = requiresSetup
    ? '출석을 시작하려면 단말기를 설정해 주세요.'
    : loadError?.message ?? (snapshot ? undefined : '현재 수업을 확인하고 있어요.')

  return (
    <KioskActivityFrame lightOnly>
      <HomeScreen
        isActive={isActive}
        classroomName={classroomName}
        courseName={snapshot?.data.course.name}
        statusMessage={statusMessage ?? (snapshot && !available ? '현재 출석 가능한 차시가 없어요.' : undefined)}
        canStart={available}
        onStart={start}
        onOpenSetup={() => setShowSetup(true)}
        onResolveStatus={requiresSetup ? () => setShowSetup(true) : loadError ? refreshSession : undefined}
        resolveLabel={requiresSetup ? '단말기 설정' : '다시 조회하기'}
      />
      <KioskSetupDialog
        open={showSetup}
        deviceId={deviceId}
        onDismiss={() => setShowSetup(false)}
        onSave={(savedId) => {
          setDeviceId(savedId)
          setShowSetup(false)
          refreshSession()
        }}
      />
    </KioskActivityFrame>
  )
}
