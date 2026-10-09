/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useEffect, useRef } from 'react'

import { clearPetBackground } from './background'

type TransparentMediaProps = {
  src: string
  poster: string
  fallbackPoster?: string
  loop?: boolean
  onEnded?: () => void
  onError?: () => void
  static?: boolean
}

export function TransparentMedia(props: TransparentMediaProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !context) return
    let cancelled = false
    let timer = 0
    const draw = (source: HTMLImageElement | HTMLVideoElement) => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      const width =
        source instanceof HTMLVideoElement
          ? source.videoWidth
          : source.naturalWidth
      const height =
        source instanceof HTMLVideoElement
          ? source.videoHeight
          : source.naturalHeight
      if (!width || !height) return
      const scale = Math.min(canvas.width / width, canvas.height / height)
      const targetWidth = width * scale
      const targetHeight = height * scale
      context.drawImage(
        source,
        (canvas.width - targetWidth) / 2,
        (canvas.height - targetHeight) / 2,
        targetWidth,
        targetHeight
      )
      const frame = context.getImageData(0, 0, canvas.width, canvas.height)
      clearPetBackground(frame)
      context.putImageData(frame, 0, 0)
    }
    const poster = new Image()
    poster.addEventListener(
      'load',
      () => {
        if (
          !cancelled &&
          (props.static || !videoRef.current || videoRef.current.readyState < 2)
        ) {
          draw(poster)
        }
      },
      { once: true }
    )
    poster.addEventListener(
      'error',
      () => {
        if (
          !cancelled &&
          props.fallbackPoster &&
          poster.getAttribute('src') !== props.fallbackPoster
        ) {
          poster.src = props.fallbackPoster
        }
      },
      { once: true }
    )
    poster.src = props.poster
    if (!props.static) {
      const tick = () => {
        const video = videoRef.current
        if (
          !document.hidden &&
          video &&
          video.readyState >= 2 &&
          !video.paused
        ) {
          draw(video)
        }
        timer = window.setTimeout(tick, 1000 / 24)
      }
      tick()
    }
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [props.src, props.poster, props.static, props.fallbackPoster])

  return (
    <>
      <canvas
        ref={canvasRef}
        width={444}
        height={444}
        aria-hidden='true'
        className='pointer-events-none size-full object-contain drop-shadow-lg'
      />
      {!props.static && (
        <video
          ref={videoRef}
          src={props.src}
          autoPlay
          muted
          playsInline
          loop={props.loop}
          onEnded={props.onEnded}
          onError={props.onError}
          aria-hidden='true'
          className='pointer-events-none absolute size-px opacity-0'
        />
      )}
    </>
  )
}
