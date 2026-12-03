import { ActionButton, ContentDialog, ResponsivePair, Text, TextField, VStack } from '@seed-design/react'
import { useState, type FormEvent } from 'react'
import { saveKioskCredentials } from '../api/kioskAttendance'

type KioskSetupDialogProps = {
  open: boolean
  deviceId?: string
  onDismiss: () => void
  onSave: (deviceId: string) => void
}

export function KioskSetupDialog({ open, deviceId, onDismiss, onSave }: KioskSetupDialogProps) {
  const [feedback, setFeedback] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const id = String(values.get('deviceId') ?? '').trim()
    const key = String(values.get('deviceKey') ?? '')

    try {
      saveKioskCredentials({ deviceId: id, deviceKey: key })
      setFeedback('')
      onSave(id)
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : '단말기 설정을 저장할 수 없어요.')
    }
  }

  return (
    <ContentDialog.Root open={open} onOpenChange={(nextOpen) => {
      if (!nextOpen) onDismiss()
      setFeedback('')
    }}>
      <ContentDialog.Positioner className="kiosk-admin-options__overlay">
        <ContentDialog.Backdrop />
        {open && (
          <ContentDialog.Content asChild>
            <form onSubmit={handleSubmit} autoComplete="off">
              <ContentDialog.Header>
                <ContentDialog.Title>출석 단말기 설정</ContentDialog.Title>
                <ContentDialog.Description>이 단말기에 발급된 ID와 키를 입력해 주세요.</ContentDialog.Description>
              </ContentDialog.Header>
              <ContentDialog.Body>
                <VStack gap="x3">
                  <TextField.Root size="medium">
                    <TextField.Input name="deviceId" aria-label="단말기 ID" placeholder="단말기 ID" defaultValue={deviceId} required />
                  </TextField.Root>
                  <TextField.Root size="medium">
                    <TextField.Input name="deviceKey" aria-label="단말기 키" placeholder="단말기 키" type="password" required />
                  </TextField.Root>
                  {feedback && <Text as="p" role="alert" color="fg.critical">{feedback}</Text>}
                </VStack>
              </ContentDialog.Body>
              <ContentDialog.Footer>
                <ResponsivePair gap="x2">
                  <ContentDialog.Action asChild>
                    <ActionButton type="button" variant="neutralWeak">취소</ActionButton>
                  </ContentDialog.Action>
                  <ActionButton type="submit" variant="brandSolid">저장</ActionButton>
                </ResponsivePair>
              </ContentDialog.Footer>
            </form>
          </ContentDialog.Content>
        )}
      </ContentDialog.Positioner>
    </ContentDialog.Root>
  )
}
