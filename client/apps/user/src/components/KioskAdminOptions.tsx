import {
  ActionButton,
  Box,
  ContentDialog,
  Grid,
  ResponsivePair,
  SwipeableMenuSheet,
  Text,
  TextField,
  VStack,
} from '@seed-design/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { sendKioskDeviceAction, verifyKioskAdminPin, type KioskDeviceAction } from '../api/kioskAdmin'

const CLASSROOM_CLICKS_REQUIRED = 10
const PIN_LENGTH = 4
const PIN_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']

type AdminAction = 'reload' | KioskDeviceAction
type AdminOverlay = { kind: 'pin' } | { kind: 'menu'; token: string } | null

const ADMIN_ACTIONS: { action: AdminAction; label: string }[] = [
  { action: 'reload', label: '페이지 새로고침' },
  { action: 'toggle-kiosk', label: '키오스크 전환' },
  { action: 'reboot', label: '기기 재시작' },
  { action: 'poweroff', label: '기기 종료' },
]

export function KioskAdminOptions({ classroomName, onOpenSetup }: {
  classroomName: string
  onOpenSetup: () => void
}) {
  const [overlay, setOverlay] = useState<AdminOverlay>(null)
  const [pin, setPin] = useState('')
  const [feedback, setFeedback] = useState('')
  const [isPending, setIsPending] = useState(false)
  const classroomClicks = useRef(0)
  const pendingRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      pendingRequest.current?.abort()
      pendingRequest.current = null
    }
  }, [])

  function handleClassroomClick() {
    if (overlay) return

    classroomClicks.current += 1
    if (classroomClicks.current < CLASSROOM_CLICKS_REQUIRED) return

    classroomClicks.current = 0
    setOverlay({ kind: 'pin' })
  }

  function dismiss() {
    pendingRequest.current?.abort()
    pendingRequest.current = null
    setIsPending(false)
    setOverlay(null)
    setPin('')
    setFeedback('')
  }

  function updatePin(value: string) {
    setPin(value.replace(/\D/g, '').slice(0, PIN_LENGTH))
    setFeedback('')
  }

  async function runRequest<T>(request: (signal: AbortSignal) => Promise<T>, onSuccess: (result: T) => void) {
    const controller = new AbortController()
    pendingRequest.current = controller
    setIsPending(true)
    setFeedback('')

    try {
      const result = await request(controller.signal)
      if (!controller.signal.aborted) onSuccess(result)
    } catch (error) {
      if (!controller.signal.aborted) {
        setFeedback(error instanceof Error ? error.message : '기기 요청을 완료하지 못했어요.')
      }
    } finally {
      if (pendingRequest.current === controller) {
        pendingRequest.current = null
        setIsPending(false)
      }
    }
  }

  function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (overlay?.kind !== 'pin' || pin.length !== PIN_LENGTH || pendingRequest.current) return

    setPin('')
    void runRequest(
      (signal) => verifyKioskAdminPin(pin, signal),
      (token) => setOverlay({ kind: 'menu', token }),
    )
  }

  function selectAction(action: AdminAction) {
    if (overlay?.kind !== 'menu' || pendingRequest.current) return

    if (action === 'reload') {
      window.location.reload()
      return
    }

    void runRequest(
      (signal) => sendKioskDeviceAction(action, overlay.token, signal),
      (accepted) => {
        setOverlay(accepted ? null : { kind: 'pin' })
        if (!accepted) setFeedback('관리자 인증이 만료됐어요. 코드를 다시 입력해 주세요.')
      },
    )
  }

  return (
    <>
      <button
        className="kiosk-status-bar__classroom"
        type="button"
        aria-label={`${classroomName} 관리자 옵션`}
        aria-haspopup="dialog"
        aria-expanded={overlay !== null}
        onClick={handleClassroomClick}
      >
        <Text as="span" textStyle="t4Regular" color="fg.neutralMuted">
          {classroomName}
        </Text>
      </button>

      <ContentDialog.Root
        open={overlay?.kind === 'pin'}
        onOpenChange={(open) => {
          if (!open && overlay?.kind === 'pin') dismiss()
        }}
      >
        <ContentDialog.Positioner className="kiosk-admin-options__overlay">
          <ContentDialog.Backdrop />
          <ContentDialog.Content asChild style={{ maxHeight: 'calc(100dvh - 2 * var(--seed-dimension-x4))' }}>
            <form onSubmit={submitPin}>
              <ContentDialog.Header>
                <ContentDialog.Title>관리자 코드</ContentDialog.Title>
                <ContentDialog.Description>숫자 4자리를 입력해 주세요.</ContentDialog.Description>
              </ContentDialog.Header>
              <ContentDialog.Body>
                <VStack gap="x3">
                  <TextField.Root size="medium" disabled={isPending}>
                    <TextField.Input
                      aria-label="관리자 코드 4자리"
                      type="password"
                      inputMode="none"
                      autoComplete="off"
                      maxLength={PIN_LENGTH}
                      value={pin}
                      onChange={(event) => updatePin(event.currentTarget.value)}
                      style={{ textAlign: 'center' }}
                    />
                  </TextField.Root>
                  <Grid columns={3} gap="x2">
                    {PIN_DIGITS.map((digit) => (
                      <ActionButton
                        key={digit}
                        type="button"
                        size="medium"
                        variant="neutralWeak"
                        disabled={isPending || pin.length === PIN_LENGTH}
                        onClick={() => updatePin(pin + digit)}
                        style={digit === '0' ? { gridColumn: 2 } : undefined}
                      >
                        {digit}
                      </ActionButton>
                    ))}
                    <ActionButton
                      type="button"
                      size="medium"
                      variant="neutralWeak"
                      disabled={isPending || pin.length === 0}
                      onClick={() => updatePin(pin.slice(0, -1))}
                    >
                      지우기
                    </ActionButton>
                  </Grid>
                  {overlay?.kind === 'pin' && feedback && (
                    <Text as="p" role="alert" textStyle="t4Regular" color="fg.critical" style={{ margin: 0 }}>
                      {feedback}
                    </Text>
                  )}
                </VStack>
              </ContentDialog.Body>
              <ContentDialog.Footer>
                <ResponsivePair gap="x2">
                  <ContentDialog.Action asChild>
                    <ActionButton type="button" variant="neutralWeak">취소</ActionButton>
                  </ContentDialog.Action>
                  <ActionButton type="submit" variant="brandSolid" disabled={isPending || pin.length !== PIN_LENGTH}>
                    {isPending ? '확인 중' : '확인'}
                  </ActionButton>
                </ResponsivePair>
              </ContentDialog.Footer>
            </form>
          </ContentDialog.Content>
        </ContentDialog.Positioner>
      </ContentDialog.Root>

      <SwipeableMenuSheet.Root
        open={overlay?.kind === 'menu'}
        onOpenChange={(open) => {
          if (!open && overlay?.kind === 'menu' && !pendingRequest.current) dismiss()
        }}
      >
        <SwipeableMenuSheet.Positioner className="kiosk-admin-options__overlay">
          <SwipeableMenuSheet.Backdrop />
          <SwipeableMenuSheet.Content>
            <SwipeableMenuSheet.Handle />
            <SwipeableMenuSheet.Header>
              <SwipeableMenuSheet.Title>관리자 옵션</SwipeableMenuSheet.Title>
            </SwipeableMenuSheet.Header>
            <SwipeableMenuSheet.List>
              <SwipeableMenuSheet.Group labelAlign="center">
                <SwipeableMenuSheet.Item asChild>
                  <button type="button" disabled={isPending} onClick={() => { dismiss(); onOpenSetup() }}>
                    <SwipeableMenuSheet.ItemContent>
                      <SwipeableMenuSheet.ItemLabel>출석 단말기 설정</SwipeableMenuSheet.ItemLabel>
                    </SwipeableMenuSheet.ItemContent>
                  </button>
                </SwipeableMenuSheet.Item>
                {ADMIN_ACTIONS.map(({ action, label }) => (
                  <SwipeableMenuSheet.Item key={action} asChild tone={action === 'poweroff' ? 'critical' : undefined}>
                    <button type="button" disabled={isPending} onClick={() => selectAction(action)}>
                      <SwipeableMenuSheet.ItemContent>
                        <SwipeableMenuSheet.ItemLabel>{label}</SwipeableMenuSheet.ItemLabel>
                      </SwipeableMenuSheet.ItemContent>
                    </button>
                  </SwipeableMenuSheet.Item>
                ))}
              </SwipeableMenuSheet.Group>
            </SwipeableMenuSheet.List>
            <SwipeableMenuSheet.Footer>
              {overlay?.kind === 'menu' && feedback && (
                <Box paddingY="x2">
                  <Text role="alert" textStyle="t4Regular" color="fg.critical">{feedback}</Text>
                </Box>
              )}
              <SwipeableMenuSheet.CloseButton asChild>
                <button type="button" disabled={isPending}>닫기</button>
              </SwipeableMenuSheet.CloseButton>
            </SwipeableMenuSheet.Footer>
          </SwipeableMenuSheet.Content>
        </SwipeableMenuSheet.Positioner>
      </SwipeableMenuSheet.Root>
    </>
  )
}
