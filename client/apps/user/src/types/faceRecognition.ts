import { createContext, type Dispatch, type SetStateAction } from 'react'
import type { RecognitionResponse } from '../api/kioskAttendance'

type MatchedRecognition = Extract<RecognitionResponse, { result: 'MATCHED' }>

export type PendingRecognition = {
  match: MatchedRecognition
  expiresAt: number
}

export const RecognitionContext = createContext<{
  recognition: PendingRecognition | null
  setRecognition: Dispatch<SetStateAction<PendingRecognition | null>>
}>({ recognition: null, setRecognition: () => undefined })

export type FaceRecognitionResult = {
  kind: 'success' | 'not-recognized' | 'attendance-locked' | 'request-error' | 'camera-denied' | 'camera-unavailable' | 'camera-error'
  description?: string
  homeOnly?: boolean
}
