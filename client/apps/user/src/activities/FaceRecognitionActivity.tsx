import { useContext, useEffect, useRef, useState } from 'react'
import { useActivity, useActivityParams, useFlow, type ActivityComponentType } from '@stackflow/react'
import { KioskApiError, recognizeFace } from '../api/kioskAttendance'
import { useCameraPreview, type CameraPreviewStatus } from '../hooks/useCameraPreview'
import { FaceRecognitionScreen } from '../screens/FaceRecognitionScreen'
import { RecognitionContext, type FaceRecognitionResult, type PendingRecognition } from '../types/faceRecognition'
import { KioskActivityFrame } from './KioskActivityFrame'
import { useReturnHome } from './useReturnHome'

const CAPTURE_DELAY_MS = 3000
const RESULT_DISPLAY_DURATION_MS = 1600

const cameraResults: Partial<Record<CameraPreviewStatus, FaceRecognitionResult>> = {
  denied: { kind: 'camera-denied' },
  unavailable: { kind: 'camera-unavailable' },
  error: { kind: 'camera-error' },
}

const HOME_ERROR_CODES = new Set([
  'DEVICE_UNAUTHORIZED', 'DEVICE_NOT_CONFIGURED', 'COURSE_FORBIDDEN',
  'SESSION_NOT_FOUND', 'SESSION_NOT_OPEN', 'SESSION_CLOSED',
])

export const FaceRecognitionActivity: ActivityComponentType<'FaceRecognition'> = () => {
  const { isTop, transitionState } = useActivity()
  const { courseId, sessionId, serverTimeOffset } = useActivityParams<'FaceRecognition'>()
  const { push } = useFlow()
  const returnHome = useReturnHome()
  const { setRecognition } = useContext(RecognitionContext)
  const isActive = isTop && transitionState === 'enter-done'
  const { videoRef, status: cameraStatus, retry: retryCamera, captureImage } = useCameraPreview(isActive)
  const [result, setResult] = useState<FaceRecognitionResult | null>(null)
  const [attempt, setAttempt] = useState(0)
  const matchedRef = useRef<PendingRecognition | null>(null)

  useEffect(() => {
    if (isActive) setResult(null)
  }, [isActive])

  useEffect(() => {
    if (!isActive || cameraStatus !== 'ready') return

    const controller = new AbortController()
    async function recognize() {
      const capturedAt = new Date().toISOString()

      try {
        const response = await captureImage().catch(() => null).then((imageBlob) => {
          if (!imageBlob || controller.signal.aborted) return null
          return recognizeFace({ courseId, sessionId, capturedAt, imageBlob }, controller.signal)
        })
        if (controller.signal.aborted) return

        if (!response) {
          setResult({ kind: 'camera-error' })
          return
        }

        switch (response.result) {
          case 'MATCHED': {
            const now = performance.now()
            const expiresAt = Math.min(Date.parse(response.expiresAt) - Number(serverTimeOffset), now + 60_000)
            matchedRef.current = { match: response, expiresAt }
            setResult({ kind: 'success' })
            break
          }
          case 'RETRY':
            setResult({ kind: 'not-recognized', description: response.message })
            break
          case 'ALREADY_CHECKED_IN':
            push('AttendanceComplete', {
              result: response.result,
              status: response.status,
              checkedInAt: response.checkedInAt ?? undefined,
            })
            break
          case 'ATTENDANCE_LOCKED':
            setResult({ kind: 'attendance-locked', description: response.message, homeOnly: true })
            break
          default:
            setResult({ kind: 'request-error', description: '서버 응답을 확인할 수 없어요.' })
        }
      } catch (error) {
        if (controller.signal.aborted) return
        setResult({
          kind: 'request-error',
          description: error instanceof KioskApiError ? error.message : undefined,
          homeOnly: error instanceof KioskApiError && HOME_ERROR_CODES.has(error.code),
        })
      }
    }

    const captureTimer = window.setTimeout(() => void recognize(), CAPTURE_DELAY_MS)

    return () => {
      controller.abort()
      window.clearTimeout(captureTimer)
    }
  }, [attempt, cameraStatus, captureImage, courseId, isActive, push, serverTimeOffset, sessionId])

  useEffect(() => {
    const matched = matchedRef.current
    if (!isActive || result?.kind !== 'success' || !matched) return

    const timer = window.setTimeout(() => {
      matchedRef.current = null
      setRecognition(matched)
      push('RecognitionConfirmation', {})
    }, RESULT_DISPLAY_DURATION_MS)

    return () => window.clearTimeout(timer)
  }, [isActive, push, result, setRecognition])

  function retryRecognition() {
    setResult(null)
    setAttempt((value) => value + 1)
    if (cameraStatus !== 'ready') retryCamera()
  }

  return (
    <KioskActivityFrame edgeToEdge lightOnly>
      <FaceRecognitionScreen
        isActive={isActive}
        videoRef={videoRef}
        cameraStatus={cameraStatus}
        result={result ?? cameraResults[cameraStatus] ?? null}
        onRetry={retryRecognition}
        onReturnHome={returnHome}
      />
    </KioskActivityFrame>
  )
}
