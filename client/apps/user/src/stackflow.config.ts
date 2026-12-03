import { defineConfig } from '@stackflow/config'
import type { AttendanceStatus } from './api/kioskAttendance'

declare module '@stackflow/config' {
  interface Register {
    Home: Record<string, never>
    FaceRecognition: { courseId: string; sessionId: string; serverTimeOffset: string }
    RecognitionConfirmation: Record<string, never>
    AttendanceComplete: { result: 'CHECKED_IN' | 'ALREADY_CHECKED_IN'; status: AttendanceStatus; checkedInAt?: string }
    Guide: Record<string, never>
  }
}

export const config = defineConfig({
  activities: [
    { name: 'Home' },
    { name: 'FaceRecognition' },
    { name: 'RecognitionConfirmation' },
    { name: 'AttendanceComplete' },
    { name: 'Guide' },
  ],
  initialActivity: () => 'Home',
  transitionDuration: 300,
})
