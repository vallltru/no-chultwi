import { ActionButton, Avatar, Box, HStack, IdentityPlaceholder, Text, VStack } from '@seed-design/react'
import type { RecognitionCandidate } from '../api/kioskAttendance'

type RecognitionConfirmationScreenProps = {
  student: RecognitionCandidate
  feedback: string
  isSubmitting: boolean
  isActive: boolean
  onReject: () => void
  onConfirm: () => void
}

export const RecognitionConfirmationScreen = ({
  student,
  feedback,
  isSubmitting,
  isActive,
  onReject,
  onConfirm,
}: RecognitionConfirmationScreenProps) => {
  return (
    <VStack height="full" width="full">
      <Box flexGrow={1} />

      <VStack width="full" align="center" gap="x6">
        <Text as="h1" textStyle="t12Bold" color="fg.neutral" align="center">
          {student.name} 학생으로<br />출결 확인 할까요?
        </Text>

        <HStack
          as="section"
          aria-label="인식된 학생 정보"
          alignSelf="stretch"
          align="center"
          gap="x5"
          marginX="x2"
          padding="x6"
          bg="bg.neutralWeak"
          borderRadius="r4"
        >
          <Avatar.Root size="64" aria-hidden="true" style={{ flexShrink: 0 }}>
            <Avatar.Fallback>
              <IdentityPlaceholder.Root identity="person">
                <IdentityPlaceholder.Image />
              </IdentityPlaceholder.Root>
            </Avatar.Fallback>
          </Avatar.Root>
          <VStack gap="x1">
            <Text textStyle="t7Bold" color="fg.neutral">
              {student.name}
            </Text>
            <Text textStyle="t5Regular" color="fg.neutral">
              {student.department} {String(student.admissionYear).slice(-2)}학번
            </Text>
          </VStack>
        </HStack>
      </VStack>

      <Box flexGrow={4} />

      {feedback && <Text as="p" role="alert" textStyle="t5Regular" color="fg.critical" align="center">{feedback}</Text>}
      <HStack width="full" gap="x3">
        <ActionButton type="button" size="large" variant="neutralWeak" style={{ flex: 1 }} disabled={!isActive || isSubmitting} onClick={onReject}>
          제가 아니에요
        </ActionButton>
        <ActionButton type="button" size="large" variant="brandSolid" style={{ flex: 1 }} disabled={!isActive || isSubmitting} onClick={onConfirm}>
          {isSubmitting ? '처리 중' : feedback ? '다시 시도' : '전자출결'}
        </ActionButton>
      </HStack>
    </VStack>
  )
}
