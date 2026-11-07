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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { startStunProbe } from '../stun-probe'

class Peer {
  static peers: Peer[] = []
  onicecandidate:
    | ((event: { candidate: Partial<RTCIceCandidate> | null }) => void)
    | null = null
  close = vi.fn()
  createDataChannel = vi.fn()
  createOffer = vi.fn().mockResolvedValue({ type: 'offer', sdp: '' })
  setLocalDescription = vi.fn().mockResolvedValue(undefined)
  constructor() {
    Peer.peers.push(this)
  }
  candidate(address: string, type: RTCIceCandidateType = 'srflx') {
    this.onicecandidate?.({ candidate: { address, type } })
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  Peer.peers = []
})

describe('optional STUN telemetry', () => {
  it('returns an empty snapshot when WebRTC is unavailable', () => {
    vi.stubGlobal('RTCPeerConnection', undefined)
    const probe = startStunProbe(['stun:example.com:3478'])
    expect(probe.getIPs()).toEqual([])
    probe.stop()
  })

  it('collects unique reflexive IPv4 and global host IPv6 without awaiting completion', () => {
    vi.stubGlobal('RTCPeerConnection', Peer)
    const probe = startStunProbe([
      'stun:example.com:3478',
      'stun:second.example:3478',
    ])
    expect(probe.getIPs()).toEqual([])
    Peer.peers[0].candidate('8.8.8.8')
    Peer.peers[1].candidate('8.8.8.8')
    Peer.peers[0].candidate('2001:4860:0000::1', 'host')
    Peer.peers[0].candidate('10.0.0.1', 'host')
    Peer.peers[0].candidate('host.local', 'host')
    Peer.peers[0].candidate('fe80::1', 'host')
    Peer.peers[0].candidate('1.1.1.1', 'relay')
    expect(probe.getIPs()).toEqual(['8.8.8.8', '2001:4860::1'])
    probe.stop()
    expect(Peer.peers.every((peer) => peer.close.mock.calls.length === 1)).toBe(
      true
    )
    Peer.peers[0].candidate('1.1.1.1')
    expect(probe.getIPs()).toEqual(['8.8.8.8', '2001:4860::1'])
  })

  it('stops after the timeout and does not revive a closed connection after a delayed offer', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('RTCPeerConnection', Peer)
    const probe = startStunProbe(['stun:example.com:3478'])
    vi.advanceTimersByTime(2500)
    await Promise.resolve()
    expect(Peer.peers[0].close).toHaveBeenCalledOnce()
    expect(Peer.peers[0].setLocalDescription).not.toHaveBeenCalled()
    expect(probe.getIPs()).toEqual([])
  })

  it('degrades to an empty snapshot when the browser blocks connections', () => {
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor() {
          throw new Error('blocked')
        }
      }
    )
    const probe = startStunProbe(['stun:example.com:3478'])
    expect(probe.getIPs()).toEqual([])
    probe.stop()
  })
})
