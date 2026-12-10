export interface IceConfig {
  iceServers: RTCIceServer[];
}

/**
 * Public STUN servers for WebRTC NAT traversal.
 * Optional TURN relay can be configured via Vite env vars at build time
 * without committing any credentials to the repository.
 */
export function getIceConfig(): IceConfig {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ];

  const turnUrl = import.meta.env?.VITE_TURN_URL as string | undefined;
  const turnUser = import.meta.env?.VITE_TURN_USERNAME as string | undefined;
  const turnCred = import.meta.env?.VITE_TURN_CREDENTIAL as string | undefined;

  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCred ? { credential: turnCred } : {}),
    });
  }

  return { iceServers };
}
