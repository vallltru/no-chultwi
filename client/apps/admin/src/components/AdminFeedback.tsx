import { IconExclamationmarkCircleFill } from '@karrotmarket/react-monochrome-icon'
import { ActionButton, Callout, HStack, Icon, Text, VStack } from '@seed-design/react'
import type { AdminError } from '../useAdminResource'

export function AdminFeedback({ error, onRetry }: { error: AdminError; onRetry?: () => void }) {
  return (
    <Callout.Root tone="critical" role="alert">
      <Callout.Content>
        <HStack gap="x2" align="flex-start">
          <Icon svg={<IconExclamationmarkCircleFill />} color="fg.critical" size="x4" />
          <VStack gap="x2" align="flex-start">
            <Callout.Description>{error.message}</Callout.Description>
            {error.requestId && (
              <Text textStyle="t2Regular" color="fg.neutralMuted" className="admin-request-id">
                요청 ID {error.requestId}
              </Text>
            )}
            {onRetry && <ActionButton type="button" size="small" variant="neutralWeak" onClick={onRetry}>다시 시도</ActionButton>}
          </VStack>
        </HStack>
      </Callout.Content>
    </Callout.Root>
  )
}
