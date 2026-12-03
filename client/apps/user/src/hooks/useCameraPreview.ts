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

    const { readyState, videoWidth, videoHeight, clientWidth, clientHeight } = videoElement
    const guideSize = Math.min(clientWidth, clientHeight)
    const sourceSize = Math.min(videoWidth, videoHeight)
    if (readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !sourceSize || !guideSize) {
      return null
    }

    const canvas = document.createElement('canvas')
    canvas.width = guideSize
    canvas.height = guideSize

    const context = canvas.getContext('2d')
    if (!context) return null

    // The round guide shows a centered, object-fit: cover square.
    // Match the preview's scaleX(-1) rotate(...) transform around its center.
    const halfGuide = guideSize / 2
    context.translate(halfGuide, halfGuide)
    context.scale(-1, 1)
    context.rotate(CAMERA_ROTATION_DEGREES * Math.PI / 180)
    context.drawImage(
      videoElement,
      (videoWidth - sourceSize) / 2,
      (videoHeight - sourceSize) / 2,
      sourceSize,
      sourceSize,
      -halfGuide,
      -halfGuide,
      guideSize,
      guideSize,
    )

    return new Promise((resolve) => {
      canvas.toBlob((image) => {
        canvas.width = 0
        canvas.height = 0
        resolve(image)
      }, 'image/jpeg')
    })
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
