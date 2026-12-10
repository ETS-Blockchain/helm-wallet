import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { Icon } from '../../app/icons'
import { assertScannedAddress } from './scanAddress'

type ScanState = 'starting' | 'scanning' | 'error'

interface DetectedBarcode {
  rawValue: string
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

function cameraErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access was denied. Enter the address manually instead.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found. Enter the address manually instead.'
  }
  return 'The camera could not start. Enter the address manually instead.'
}

/**
 * User-initiated only. Every exit path stops the MediaStream: close, escape,
 * unmount, navigation, and a vault lock all tear the video tracks down.
 */
export function ScanAddressDialog({
  open,
  locked = false,
  onClose,
  onScanned,
}: {
  open: boolean
  locked?: boolean
  onClose: () => void
  onScanned: (address: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const cancelledRef = useRef(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  const onScannedRef = useRef(onScanned)
  const [state, setState] = useState<ScanState>('starting')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])
  useEffect(() => {
    onScannedRef.current = onScanned
  }, [onScanned])

  useEffect(() => {
    if (!open) {
      return
    }
    if (locked) {
      onCloseRef.current()
      return
    }
    cancelledRef.current = false
    setState('starting')
    setMessage(null)
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 0)

    function stop() {
      cancelledRef.current = true
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
      }
      const stream = streamRef.current
      streamRef.current = null
      stream?.getTracks().forEach((track) => track.stop())
      if (videoRef.current !== null) {
        videoRef.current.srcObject = null
      }
    }

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelledRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current !== null) {
          videoRef.current.srcObject = stream
          await videoRef.current.play().catch(() => undefined)
        }
        setState('scanning')
        await beginDetection()
      } catch (error) {
        if (!cancelledRef.current) {
          setMessage(cameraErrorMessage(error))
          setState('error')
        }
      }
    }

    async function beginDetection() {
      const BarcodeDetectorCtor = (
        globalThis as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
      ).BarcodeDetector
      let detector: BarcodeDetectorLike | null = null
      if (BarcodeDetectorCtor !== undefined) {
        try {
          const formats = BarcodeDetectorCtor.getSupportedFormats
            ? await BarcodeDetectorCtor.getSupportedFormats()
            : ['qr_code']
          if (formats.includes('qr_code')) {
            detector = new BarcodeDetectorCtor({ formats: ['qr_code'] })
          }
        } catch {
          detector = null
        }
      }
      let decodeFallback: ((image: ImageData) => string | null) | null = null
      if (detector === null) {
        try {
          const module = await import('jsqr')
          const jsQR = module.default
          decodeFallback = (image) => {
            const result = jsQR(image.data, image.width, image.height)
            return result?.data ?? null
          }
        } catch {
          setMessage(
            'This browser cannot read QR codes. Enter the address manually instead.',
          )
          setState('error')
          stop()
          return
        }
      }

      const scan = async () => {
        if (cancelledRef.current) {
          return
        }
        const video = videoRef.current
        const canvas = canvasRef.current
        if (video === null || canvas === null || video.videoWidth === 0) {
          return
        }
        let raw: string | null = null
        try {
          if (detector !== null) {
            const codes = await detector.detect(video)
            raw = codes[0]?.rawValue ?? null
          } else if (decodeFallback !== null) {
            const width = Math.min(video.videoWidth, 640)
            const height = Math.round(
              (video.videoHeight / video.videoWidth) * width,
            )
            canvas.width = width
            canvas.height = height
            const context = canvas.getContext('2d', {
              willReadFrequently: true,
            })
            if (context === null) {
              return
            }
            context.drawImage(video, 0, 0, width, height)
            raw = decodeFallback(context.getImageData(0, 0, width, height))
          }
        } catch {
          return
        }
        if (raw === null || cancelledRef.current) {
          return
        }
        try {
          const address = assertScannedAddress(raw)
          stop()
          onScannedRef.current(address)
          onCloseRef.current()
        } catch {
          stop()
          setMessage(
            'That QR code does not contain a 64-character address or a 128-character data-tagged address. Enter the address manually.',
          )
          setState('error')
        }
      }

      timerRef.current = window.setInterval(() => {
        void scan()
      }, 240)
    }

    void start()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || panelRef.current === null) {
        return
      }
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) {
        return
      }
      const first = focusable[0]!
      const last = focusable[focusable.length - 1]!
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', onKeyDown)
      stop()
      previousFocusRef.current?.focus()
    }
  }, [locked, open])

  useEffect(() => {
    if (!open) {
      return
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  if (!open) {
    return null
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-end bg-ink/45 p-0 sm:place-items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="scan-address-title"
        aria-describedby="scan-address-help"
        className="pop-in max-h-[calc(100dvh-1rem)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-t-[18px] border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-lift sm:max-h-[calc(100dvh-2rem)] sm:rounded-[16px] sm:pb-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="scan-address-title"
              className="text-[17px] font-semibold tracking-[-0.01em]"
            >
              Scan an address
            </h2>
            <p
              id="scan-address-help"
              className="mt-1 text-[13px] leading-5 text-muted"
            >
              Point the camera at a Helm address QR code.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close scanner"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-[9px] text-muted hover:bg-surface-muted hover:text-ink"
          >
            <Icon name="x" size={17} />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-[12px] border border-line bg-ink/90">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Camera preview"
            className="aspect-square max-h-[45dvh] w-full object-cover short:max-h-[38dvh]"
          />
          <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
        </div>

        <p
          role={state === 'error' ? 'alert' : 'status'}
          className={
            state === 'error'
              ? 'mt-3 text-[13px] leading-5 text-warning'
              : 'mt-3 text-[13px] leading-5 text-muted'
          }
        >
          {state === 'error'
            ? message
            : state === 'starting'
              ? 'Starting the camera…'
              : 'Looking for a code…'}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-11 items-center rounded-[10px] border border-control-line px-3.5 text-[13px] font-medium text-ink hover:bg-surface-muted"
          >
            Enter address manually
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
