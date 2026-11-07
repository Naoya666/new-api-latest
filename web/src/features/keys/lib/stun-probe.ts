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
// The snapshot is optional telemetry. Never await ICE gathering to create a key.
export function startStunProbe(servers: string[]) {
  const ips = new Set<string>()
  const connections: RTCPeerConnection[] = []
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    clearTimeout(timeout)
    for (const connection of connections) {
      connection.onicecandidate = null
      connection.close()
    }
  }
  const timeout = setTimeout(stop, 2500)
  if (typeof RTCPeerConnection === 'undefined') {
    stop()
    return { getIPs: () => [] as string[], stop }
  }
  for (const server of servers.slice(0, 8)) {
    try {
      const connection = new RTCPeerConnection({
        iceServers: [{ urls: server }],
        iceCandidatePoolSize: 0,
      })
      connections.push(connection)
      connection.onicecandidate = (event) => {
        const candidate = event.candidate
        if (stopped || !candidate || ips.size >= 8) return
        const address = candidate.address
        if (!address || address.length > 45) return
        if (candidate.type !== 'srflx' && candidate.type !== 'host') return
        // Host IPv4 is normally private; global host IPv6 can be useful even
        // when a STUN server is reachable only over IPv4. Exclude mDNS names.
        if (address.includes(':') && /^[23][0-9a-f]{0,3}:/i.test(address)) {
          try {
            const normalized = new URL(`http://[${address}]/`).hostname
            ips.add(normalized.slice(1, -1))
          } catch {
            /* Ignore invalid candidates. */
          }
        } else if (
          candidate.type === 'srflx' &&
          /^(\d{1,3}\.){3}\d{1,3}$/.test(address)
        ) {
          ips.add(address)
        }
      }
      connection.createDataChannel('network-probe')
      void connection
        .createOffer()
        .then((offer) => {
          if (!stopped) return connection.setLocalDescription(offer)
        })
        .catch(() => {
          /* Unsupported or blocked WebRTC is expected. */
        })
    } catch {
      /* An invalid/unavailable server must not disable the others. */
    }
  }
  return { getIPs: () => [...ips], stop }
}
