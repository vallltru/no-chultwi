import { IconExclamationmarkCircleFill } from '@karrotmarket/react-monochrome-icon'
import {
  ActionButton,
  Badge,
  Callout,
  Field,
  HStack,
  Icon,
  ResponsiveDialog,
  SegmentedControl,
  Text,
  TextField,
  VStack,
} from '@seed-design/react'
import { useId, useRef, useState, type FormEvent } from 'react'
import type {
  AttendanceCorrection,
  AttendanceItem,
  CorrectableAttendanceStatus,
} from '../api/adminApi'
import './CorrectionDialog.css'

const reasonLimit = 255

const statusDisplay = {
  PRESENT: { label: '출석', tone: 'positive' },
  LATE: { label: '지각', tone: 'warning' },
  PENDING: { label: '대기', tone: 'neutral' },
  ABSENT: { label: '결석', tone: 'critical' },
} as const

const correctionStatuses: CorrectableAttendanceStatus[] = ['PRESENT', 'LATE', 'ABSENT']

export type AttendanceCorrectionProblem = {
  message: string
  requestId?: string | null
  resultUnknown?: boolean
}

type CorrectionDialogProps = {
  student: AttendanceItem | null
  courseName: string
  sessionLabel: string
  saving: boolean
  error: AttendanceCorrectionProblem | null
  onClose: () => void
  onSubmit: (correction: AttendanceCorrection) => Promise<void>
}

export function CorrectionDialog({ student, ...props }: CorrectionDialogProps) {
  if (!student) return null

  return <CorrectionForm key={student.studentId} student={student} {...props} />
}

function CorrectionForm({
  student,
  courseName,
  sessionLabel,
  saving,
  error,
  onClose,
  onSubmit,
}: CorrectionDialogProps & { student: AttendanceItem }) {
  const [status, setStatus] = useState<CorrectableAttendanceStatus | ''>('')
  const [reason, setReason] = useState('')
  const submitInProgress = useRef(false)
  const statusLabelId = useId()
  const trimmedReason = reason.trim()
  const isLocked = saving || error?.resultUnknown === true
  const canSubmit = !isLocked && status !== '' && status !== student.status
    && trimmedReason.length > 0 && trimmedReason.length <= reasonLimit
  const currentStatus = statusDisplay[student.status]

  function close() {
    if (!saving && !submitInProgress.current) onClose()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit || submitInProgress.current) return

    submitInProgress.current = true
    try {
      await onSubmit({ status, reason: trimmedReason })
    } finally {
      submitInProgress.current = false
    }
  }

  return (
    <ResponsiveDialog.Root
      open
      onOpenChange={(open) => { if (!open) close() }}
      dialogRootProps={{ closeOnInteractOutside: false, closeOnEscape: !saving }}
      bottomSheetRootProps={{
        autoFocus: true,
        dismissible: false,
        closeOnInteractOutside: false,
        closeOnEscape: !saving,
      }}
    >
      <ResponsiveDialog.Positioner>
        <ResponsiveDialog.Backdrop />
        <ResponsiveDialog.Content className="correction-dialog" asChild>
          <form aria-busy={saving} onSubmit={submit}>
            <ResponsiveDialog.Header>
              <ResponsiveDialog.Title>출결 정정</ResponsiveDialog.Title>
              <ResponsiveDialog.Description>
                {courseName} · {sessionLabel}
              </ResponsiveDialog.Description>
            </ResponsiveDialog.Header>
            <ResponsiveDialog.Body className="correction-dialog__body">
              <VStack gap="x5">
                <HStack className="correction-dialog__student" align="center" justify="space-between" gap="x3">
                  <VStack gap="x1">
                    <Text textStyle="t5Bold">{student.name}</Text>
                    <Text textStyle="t3Regular" color="fg.neutralMuted">학번 {student.studentNumber}</Text>
                  </VStack>
                  <VStack align="flex-end" gap="x1">
                    <Text textStyle="t3Regular" color="fg.neutralMuted">현재 상태</Text>
                    <Badge tone={currentStatus.tone} variant="outline">{currentStatus.label}</Badge>
                  </VStack>
                </HStack>

                <VStack gap="x2">
                  <Text id={statusLabelId} textStyle="t4Bold">변경할 상태</Text>
                  <SegmentedControl.Root
                    aria-labelledby={statusLabelId}
                    aria-required="true"
                    disabled={isLocked}
                    name="status"
                    value={status}
                    onValueChange={(value) => {
                      const selected = correctionStatuses.find((item) => item === value)
                      if (selected) setStatus(selected)
                    }}
                  >
                    <SegmentedControl.Indicator />
                    {correctionStatuses.map((option) => (
                      <SegmentedControl.Item key={option} value={option} disabled={option === student.status}>
                        <SegmentedControl.ItemHiddenInput />
                        {statusDisplay[option].label}
                      </SegmentedControl.Item>
                    ))}
                  </SegmentedControl.Root>
                </VStack>

                {status === 'ABSENT' && (
                  <Callout.Root tone="warning" role="status">
                    <HStack gap="x2" align="flex-start">
                      <Icon svg={<IconExclamationmarkCircleFill />} />
                      <Callout.Content>
                        <Callout.Description>결석으로 정정하면 이 차시의 키오스크 출석이 차단됩니다.</Callout.Description>
                      </Callout.Content>
                    </HStack>
                  </Callout.Root>
                )}

                <Field.Root required disabled={isLocked}>
                  <Field.Header>
                    <Field.Label>정정 사유 <Field.IndicatorText>필수</Field.IndicatorText></Field.Label>
                  </Field.Header>
                  <TextField.Root>
                    <TextField.Textarea
                      name="reason"
                      value={reason}
                      onChange={(event) => setReason(event.currentTarget.value)}
                      maxLength={reasonLimit}
                      placeholder="출결을 정정한 이유를 입력해 주세요."
                    />
                  </TextField.Root>
                  <Field.Footer>
                    <Field.Description>정정 사유는 감사 기록에 저장됩니다.</Field.Description>
                    <Field.CharacterCount current={reason.length} max={reasonLimit} />
                  </Field.Footer>
                </Field.Root>

                {error && (
                  <Callout.Root tone={error.resultUnknown ? 'warning' : 'critical'} role="alert">
                    <Callout.Content>
                      <Callout.Title>{error.resultUnknown ? '정정 결과를 확인해 주세요' : '정정을 저장하지 못했습니다'}</Callout.Title>
                      <Callout.Description>{error.message}</Callout.Description>
                      {error.requestId && <Callout.Description>요청 ID {error.requestId}</Callout.Description>}
                    </Callout.Content>
                  </Callout.Root>
                )}
              </VStack>
            </ResponsiveDialog.Body>
            <ResponsiveDialog.Footer>
              <HStack className="correction-dialog__actions" justify="flex-end" gap="x2">
                <ActionButton type="button" variant="neutralWeak" onClick={close} disabled={saving}>
                  {error?.resultUnknown ? '닫기' : '취소'}
                </ActionButton>
                <ActionButton type="submit" variant="brandSolid" disabled={!canSubmit}>
                  {saving ? '저장 중' : '정정 저장'}
                </ActionButton>
              </HStack>
            </ResponsiveDialog.Footer>
          </form>
        </ResponsiveDialog.Content>
      </ResponsiveDialog.Positioner>
    </ResponsiveDialog.Root>
  )
}
