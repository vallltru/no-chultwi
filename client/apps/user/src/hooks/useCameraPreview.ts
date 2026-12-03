import { useCallback, useEffect, useState } from 'react'

const configuredRotation = import.meta.env.VITE_CAMERA_ROTATION_DEGREES
export const CAMERA_ROTATION_DEGREES =
  configuredRotation === '-90' || configuredRotation === '0' ? Number(configuredRotation) : 90

export type CameraPreviewStatus =
  | 'idle'
  | 'starting'
  | 'ready'
  | 'denied'
  | 'unavailable'
  | 'error'

function cameraErrorStatus(error: unknown): CameraPreviewStatus {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'denied'
    }

    if (
      error.name === 'NotFoundError' ||
      error.name === 'NotReadableError' ||
      error.name === 'OverconstrainedError'
    ) {
      return 'unavailable'
    }
  }

  return 'error'
}

export function useCameraPreview(enabled: boolean) {
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null)
  const [status, setStatus] = useState<CameraPreviewStatus>('starting')
  const [request, setRequest] = useState(0)

  const videoRef = useCallback((element: HTMLVideoElement | null) => {
    setVideoElement(element)
  }, [])

  const retry = useCallback(() => {
    setStatus('starting')
    setRequest((value) => value + 1)
  }, [])

  const captureImage = useCallback(async (): Promise<Blob | null> => {
    if (!enabled || status !== 'ready' || !videoElement?.srcObject) return null

    const { readyState, videoWidth, videoHeight } = videoElement
    if (readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !videoWidth || !videoHeight) {
      return null
    }

    const canvas = document.createElement('canvas')
    const swapDimensions = CAMERA_ROTATION_DEGREES !== 0
    canvas.width = swapDimensions ? videoHeight : videoWidth
    canvas.height = swapDimensions ? videoWidth : videoHeight

    const context = canvas.getContext('2d')
    if (!context) return null

    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate(CAMERA_ROTATION_DEGREES * Math.PI / 180)
    context.drawImage(videoElement, -videoWidth / 2, -videoHeight / 2)

    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg'))
  }, [enabled, status, videoElement])

  useEffect(() => {
    if (!enabled || !videoElement) return
    const video = videoElement

    let cancelled = false
    let stream: MediaStream | null = null

    const stopPreview = () => {
      if (!stream) return

      for (const track of stream.getTracks()) {
        track.removeEventListener('ended', handleEnded)
        track.stop()
      }

      if (video.srcObject === stream) {
        video.pause()
        video.srcObject = null
      }

      stream = null
    }

    function handleEnded() {
      if (cancelled) return
      stopPreview()
      setStatus('unavailable')
    }

    async function startPreview() {
      // Let StrictMode finish its initial cleanup before requesting permission.
      await Promise.resolve()
      if (cancelled) return
      setStatus('starting')

      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('unavailable')
        return
      }

      let mediaStream: MediaStream

      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30 },
          },
        })
      } catch (error) {
        if (!cancelled) setStatus(cameraErrorStatus(error))
        return
      }

      // Permission can be granted after the activity has already been left.
      if (cancelled) {
        mediaStream.getTracks().forEach((track) => track.stop())
        return
      }

      stream = mediaStream
      stream.getTracks().forEach((track) => {
        track.addEventListener('ended', handleEnded)
      })

      video.muted = true
      video.playsInline = true
      video.autoplay = true
      video.srcObject = stream

      try {
        await video.play()
        if (!cancelled && stream === mediaStream) setStatus('ready')
      } catch {
        if (!cancelled && stream === mediaStream) {
          stopPreview()
          setStatus('error')
        }
      }
    }

    void startPreview()

    return () => {
      cancelled = true
      stopPreview()
      setStatus('starting')
    }
  }, [enabled, request, videoElement])

  return { videoRef, status: enabled ? status : 'idle', retry, captureImage } as const
}
