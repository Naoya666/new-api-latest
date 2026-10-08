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
// Remove only near-white pixels connected to the frame border. Enclosed white
// regions (eyes and clothing) remain opaque instead of being globally keyed out.
export function clearPetBackground(frame: ImageData): void {
  const { width, height, data } = frame
  const visited = new Uint8Array(width * height)
  const queue = new Int32Array(width * height)
  let tail = 0
  const enqueue = (pixel: number) => {
    if (visited[pixel]) return
    visited[pixel] = 1
    const offset = pixel * 4
    const low = Math.min(data[offset], data[offset + 1], data[offset + 2])
    const high = Math.max(data[offset], data[offset + 1], data[offset + 2])
    if (low < 238 || high - low > 18) return
    queue[tail++] = pixel
    data[offset + 3] = 0
  }
  for (let x = 0; x < width; x++) {
    enqueue(x)
    enqueue((height - 1) * width + x)
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width)
    enqueue(y * width + width - 1)
  }
  for (let head = 0; head < tail; head++) {
    const pixel = queue[head]
    const x = pixel % width
    if (x > 0) enqueue(pixel - 1)
    if (x + 1 < width) enqueue(pixel + 1)
    if (pixel >= width) enqueue(pixel - width)
    if (pixel + width < width * height) enqueue(pixel + width)
  }
}
