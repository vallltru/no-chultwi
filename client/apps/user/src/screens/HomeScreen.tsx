import { IconChevronRightFill } from '@karrotmarket/react-monochrome-icon'
import { ActionButton, Box, SuffixIcon, Text, VStack } from '@seed-design/react'
import { KioskStatusBar } from '../components/KioskStatusBar'
import './HomeScreen.css'

type HomeScreenProps = {
  isActive: boolean
  classroomName: string
  courseName?: string
  statusMessage?: string
  canStart: boolean
  onStart: () => void
  onOpenSetup: () => void
  onResolveStatus?: () => void
  resolveLabel: string
}

export const HomeScreen = ({
  isActive, classroomName, courseName, statusMessage, canStart, onStart, onOpenSetup, onResolveStatus, resolveLabel,
}: HomeScreenProps) => {
  return (
    <VStack height="full" justify="space-between">
      <KioskStatusBar isActive={isActive} classroomName={classroomName} onOpenSetup={onOpenSetup} />
      <Box flexGrow={1} />

      <VStack
          align="flex-start"
          paddingX="spacingX.globalGutter"
          gap="spacingY.componentDefault"
      >
        <VStack as="h1" m={0} align="flex-start">
          <Text as="span" textStyle="t14Bold" color="fg.neutral">
            여기서
          </Text>
          <Text as="span" textStyle="t14Bold" color="fg.brand">
            전자출결
          </Text>
          <Text as="span" textStyle="t14Bold" color="fg.neutral">
            해주세요
          </Text>
        </VStack>

        {courseName && (
          <Text as="p" textStyle="t8Regular" color="fg.neutralSubtle">{courseName}</Text>
        )}
        {statusMessage && (
          <Text as="p" textStyle="t5Regular" color="fg.neutralSubtle" role="status">{statusMessage}</Text>
        )}
        {onResolveStatus && (
          <ActionButton type="button" variant="neutralWeak" onClick={onResolveStatus}>
            {resolveLabel}
          </ActionButton>
        )}
      </VStack>

      <Box flexGrow={2} />

      <ActionButton
        className="home-start-button"
        data-attention={isActive && canStart}
        type="button"
        size="large"
        variant="brandSolid"
        disabled={!canStart || !isActive}
        onClick={onStart}
      >
        <Box as="span" className="home-start-button__ripple" aria-hidden="true" />
        <Box as="span" className="home-start-button__label">
          얼굴로 출석하기
        </Box>
        <SuffixIcon svg={<IconChevronRightFill />} />
      </ActionButton>
    </VStack>
  )
}
