import { useEffect, useRef, useState } from 'react'
import { useActivity, useActivityParams, type ActivityComponentType } from '@stackflow/react'
import { AttendanceCompleteScreen } from '../screens/AttendanceCompleteScreen'
import { KioskActivityFrame } from './KioskActivityFrame'
import { useReturnHome } from './useReturnHome'

const AUTO_RETURN_DELAY_MS = 5000

const completionTimeFormatter = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
})

function formatCompletionTime(checkedInAt?: string) {
    if (!checkedInAt || !Number.isFinite(Date.parse(checkedInAt))) return undefined
    const parts = completionTimeFormatter.formatToParts(new Date(checkedInAt))
    const hour = parts.find(({ type }) => type === 'hour')?.value
    const minute = parts.find(({ type }) => type === 'minute')?.value
    return `${hour}시 ${minute}분`
}

export const AttendanceCompleteActivity: ActivityComponentType<'AttendanceComplete'> =
    () => {
        const { isTop, transitionState } = useActivity()
        const { result, status, checkedInAt } = useActivityParams<'AttendanceComplete'>()
        const returnHome = useReturnHome()
        const returnHomeRef = useRef(returnHome)
        const [secondsRemaining, setSecondsRemaining] = useState(5)
        const isActive = isTop && transitionState === 'enter-done'

        useEffect(() => {
            returnHomeRef.current = returnHome
        }, [returnHome])

        useEffect(() => {
            if (!isActive) return

            setSecondsRemaining(5)

            const secondTimer = window.setTimeout(() => setSecondsRemaining(4), 1000)
            const thirdTimer = window.setTimeout(() => setSecondsRemaining(3), 2000)
            const fourthTimer = window.setTimeout(() => setSecondsRemaining(2), 3000)
            const fifthTimer = window.setTimeout(() => setSecondsRemaining(1), 4000)
            const returnTimer = window.setTimeout(() => returnHomeRef.current(), AUTO_RETURN_DELAY_MS)

            return () => {
                window.clearTimeout(secondTimer)
                window.clearTimeout(thirdTimer)
                window.clearTimeout(fourthTimer)
                window.clearTimeout(fifthTimer)
                window.clearTimeout(returnTimer)
            }
        }, [isActive])

        return (
            <KioskActivityFrame lightOnly>
                <AttendanceCompleteScreen
                    completedTimeLabel={formatCompletionTime(checkedInAt)}
                    alreadyCheckedIn={result === 'ALREADY_CHECKED_IN'}
                    status={status}
                    secondsRemaining={secondsRemaining}
                    onConfirm={returnHome}
                />
            </KioskActivityFrame>
        )
    }
