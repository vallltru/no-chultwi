const DEVICE_ADMIN_URL = 'http://127.0.0.1:8765/api/device-admin'
const REQUEST_TIMEOUT_MS = 10_000

export type KioskDeviceAction = 'toggle-kiosk' | 'reboot' | 'poweroff'

async function post(
  path: string,
  body: { pin: string } | { action: KioskDeviceAction },
  signal: AbortSignal,
  token?: string,
) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const options: RequestInit & { targetAddressSpace: 'loopback' } = {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    credentials: 'omit',
    redirect: 'error',
    targetAddressSpace: 'loopback',
  }

  try {
    return await fetch(`${DEVICE_ADMIN_URL}${path}`, options)
  } catch {
    throw new Error('기기 제어 프로그램에 연결할 수 없어요.')
  }
}

export async function verifyKioskAdminPin(pin: string, signal: AbortSignal): Promise<string> {
  const response = await post('/session', { pin }, signal)
  if (response.status === 401) throw new Error('관리자 코드가 일치하지 않아요.')
  if (response.status === 429) throw new Error('입력 횟수를 초과했어요. 잠시 후 다시 시도해 주세요.')
  if (!response.ok) throw new Error('관리자 인증을 완료하지 못했어요.')

  const session: { token?: unknown } | null = await response.json().catch(() => null)
  if (typeof session?.token !== 'string' || !session.token) {
    throw new Error('기기에서 관리자 인증 정보를 받지 못했어요.')
  }

  return session.token
}

export async function sendKioskDeviceAction(
  action: KioskDeviceAction,
  token: string,
  signal: AbortSignal,
): Promise<boolean> {
  const response = await post('/actions', { action }, signal, token)
  if (response.status === 401) return false
  if (!response.ok) throw new Error('기기 명령을 실행하지 못했어요.')
  return true
}
