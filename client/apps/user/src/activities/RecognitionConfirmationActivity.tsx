import { useContext, useEffect, useRef, useState } from 'react'
import { ActionButton, Text, VStack } from '@seed-design/react'
import { useActivity, useFlow, type ActivityComponentType } from '@stackflow/react'
import { confirmCheckIn, KioskApiError } from '../api/kioskAttendance'
import { RecognitionConfirmationScreen } from '../screens/RecognitionConfirmationScreen'
import { RecognitionContext } from '../types/faceRecognition'
import { KioskActivityFrame } from './KioskActivityFrame'
import { useReturnHome } from './useReturnHome'

const CHECK_IN_RETRY_DURATION_MS = 60_000
const RECAPTURE_CODES = new Set([
  'RECOGNITION_EXPIRED', 'RECOGNITION_CONSUMED', 'RECOGNITION_DEVICE_MISMATCH', 'IDEMPOTENCY_KEY_REUSED',
])

export const RecognitionConfirmationActivity: ActivityComponentType<'RecognitionConfirmation'> = () => {
  const { isTop, transitionState } = useActivity()
  const { pop, push } = useFlow()
  const returnHome = useReturnHome()
  const { recognition, setRecognition } = useContext(RecognitionContext)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [terminalError, setTerminalError] = useState<{ message: string; canRecapture: boolean } | null>(null)
  const [retryUntil, setRetryUntil] = useState<number | null>(null)
  const idempotencyKey = useRef<string | null>(null)
  const pendingRequest = useRef<AbortController | null>(null)
  const isActive = isTop && transitionState === 'enter-done'

  useEffect(() => {
    if (!isTop) {
      pendingRequest.current?.abort()
      setRecognition(null)
    }
    return () => pendingRequest.current?.abort()
  }, [isTop, setRecognition])

  useEffect(() => {
    if (!isActive || !recognition || isSubmitting) return

    const timeout = (retryUntil ?? recognition.expiresAt) - performance.now()
    const timer = window.setTimeout(() => {
      setRecognition(null)
      returnHome()
    }, Math.max(0, timeout))
    return () => window.clearTimeout(timer)
  }, [isActive, isSubmitting, recognition, retryUntil, returnHome, setRecognition])

  function recapture() {
    setRecognition(null)
    pop()
  }

  async function submitCheckIn() {
    if (!isActive || !recognition || pendingRequest.current) return

    const controller = new AbortController()
    pendingRequest.current = controller
    idempotencyKey.current ??= crypto.randomUUID()
    setIsSubmitting(true)
    setFeedback('')

    try {
      const response = await confirmCheckIn(recognition.match.recognitionToken, idempotencyKey.current, controller.signal)
      if (controller.signal.aborted) return
      if (response.result !== 'CHECKED_IN' && response.result !== 'ALREADY_CHECKED_IN') {
        throw new KioskApiError(200, 'INVALID_RESPONSE', '출결 결과를 확인할 수 없어요.')
      }

      setRecognition(null)
      push('AttendanceComplete', {
        result: response.result,
        status: response.status,
        checkedInAt: response.checkedInAt ?? undefined,
      })
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof KioskApiError && error.retryable) {
        setRetryUntil(performance.now() + CHECK_IN_RETRY_DURATION_MS)
        setFeedback(error.message)
      } else {
        setRecognition(null)
        setTerminalError({
          message: error instanceof KioskApiError ? error.message : '출결을 완료하지 못했어요.',
          canRecapture: error instanceof KioskApiError && RECAPTURE_CODES.has(error.code),
        })
      }
    } finally {
      pendingRequest.current = null
      if (!controller.signal.aborted) setIsSubmitting(false)
    }
  }

  return (
    <KioskActivityFrame lightOnly>
      {recognition && (
        <RecognitionConfirmationScreen
          student={recognition.match.candidate}
          feedback={feedback}
          isSubmitting={isSubmitting}
          isActive={isActive}
          onReject={recapture}
          onConfirm={() => void submitCheckIn()}
        />
      )}
      {terminalError && (
        <VStack height="full" align="center" justify="center" gap="x4">
          <Text as="h1" textStyle="t10Bold" align="center">출결을 완료하지 못했어요</Text>
          <Text as="p" role="alert" textStyle="t6Regular" align="center">{terminalError.message}</Text>
          {terminalError.canRecapture && (
            <ActionButton type="button" variant="brandSolid" onClick={recapture}>다시 촬영하기</ActionButton>
          )}
          <ActionButton type="button" variant="neutralWeak" onClick={returnHome}>홈으로</ActionButton>
        </VStack>
      )}
    </KioskActivityFrame>
  )
}
