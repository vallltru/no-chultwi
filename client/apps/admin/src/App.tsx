import {
  IconArrowLeftBracketRightLine, IconCalendarLine, IconEyeLine, IconEyeSlashLine,
  IconPersonCircleLine,
} from '@karrotmarket/react-monochrome-icon'
import { ActionButton, Box, Field, HStack, Icon, Snackbar, Text, TextField, VStack } from '@seed-design/react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { AdminApiError, getAdminProfile, loginAdmin, type AdminSession } from './api/adminApi'
import { AdminFeedback } from './components/AdminFeedback'
import { AdminWorkspace } from './AdminWorkspace'
import { describeAdminError, type AdminError } from './useAdminResource'
import './App.css'

function AdminHeader({ name, onLogout }: { name?: string; onLogout?: () => void }) {
  return (
    <Box as="header" className="admin-header">
      <HStack className="admin-header__inner" align="center" justify="space-between" gap="x3">
        <HStack align="center" gap="x2" className="admin-identity">
          <Box className="admin-identity__mark">
            <Icon svg={<IconCalendarLine />} size="x5" color="fg.brand" />
          </Box>
          <Text textStyle="t5Bold">노출튀</Text>
          <Text textStyle="t3Medium" color="fg.neutralMuted" className="admin-identity__role">관리자</Text>
        </HStack>
        {onLogout && (
          <HStack align="center" gap="x3" className="admin-account">
            <HStack align="center" gap="x1" className="admin-account__person">
              <Icon svg={<IconPersonCircleLine />} size="x4" color="fg.neutralMuted" />
              <Text textStyle="t3Medium" className="admin-account__name" title={name}>{name}</Text>
            </HStack>
            <ActionButton type="button" variant="neutralWeak" size="small" onClick={onLogout}>
              <Icon svg={<IconArrowLeftBracketRightLine />} />
              로그아웃
            </ActionButton>
          </HStack>
        )}
      </HStack>
    </Box>
  )
}

function Login({ notice, onLogin }: { notice: string; onLogin: (session: AdminSession) => void }) {
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AdminError | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current || !loginId.trim() || !password.trim()) return
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setError(null)

    try {
      const session = await loginAdmin(loginId.trim(), password, controller.signal)
      const admin = await getAdminProfile(session.accessToken, controller.signal)
      if (!controller.signal.aborted) onLogin({ ...session, admin })
    } catch (cause) {
      if (controller.signal.aborted) return
      if (cause instanceof AdminApiError && (cause.status === 401 || cause.status === 403)) {
        setError({
          message: cause.status === 403 ? '출결 관리 권한이 있는 계정으로 로그인해 주세요.' : '아이디 또는 비밀번호를 확인해 주세요.',
          requestId: cause.requestId,
        })
      } else {
        setError(describeAdminError(cause, '로그인할 수 없습니다. 잠시 후 다시 시도해 주세요.'))
      }
    } finally {
      if (request.current === controller) request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return (
    <>
      <AdminHeader />
      <Box as="main" className="admin-login">
        <VStack as="section" className="admin-login__panel" aria-labelledby="login-title" gap="x6">
          <VStack gap="x2">
            <Text id="login-title" as="h1" textStyle="t9Bold">관리자 로그인</Text>
            <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
              관리자 계정으로 로그인해 출결을 확인하세요.
            </Text>
          </VStack>
          {notice && <Text as="p" role="status" textStyle="t4Medium" color="fg.neutralMuted">{notice}</Text>}
          {error && <AdminFeedback error={error} />}
          <VStack asChild gap="x5">
          <form onSubmit={submit}>
            <Field.Root required disabled={pending} className="admin-field">
              <Field.Label>아이디</Field.Label>
              <TextField.Root size="large">
                <TextField.Input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64}
                  value={loginId} onChange={(event) => setLoginId(event.currentTarget.value)} />
              </TextField.Root>
            </Field.Root>
            <Field.Root required disabled={pending} className="admin-field">
              <Field.Label>비밀번호</Field.Label>
              <HStack align="center" gap="x2">
                <TextField.Root size="large" className="admin-login__password">
                  <TextField.Input name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                    autoCapitalize="none" spellCheck={false} maxLength={128}
                    value={password} onChange={(event) => setPassword(event.currentTarget.value)} />
                </TextField.Root>
                <ActionButton type="button" layout="iconOnly" size="large" variant="neutralWeak" disabled={pending}
                  aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 표시'}
                  onClick={() => setShowPassword((visible) => !visible)}>
                  <Icon svg={showPassword ? <IconEyeSlashLine /> : <IconEyeLine />} />
                </ActionButton>
              </HStack>
            </Field.Root>
            <ActionButton type="submit" size="large" variant="brandSolid"
              disabled={pending || !loginId.trim() || !password.trim()} aria-busy={pending}>
              {pending ? '로그인 중' : '로그인'}
            </ActionButton>
          </form>
          </VStack>
        </VStack>
      </Box>
    </>
  )
}

export default function App() {
  const [session, setSession] = useState<AdminSession | null>(null)
  const [notice, setNotice] = useState('')
  const expire = useCallback(() => {
    setSession(null)
    setNotice('로그인이 만료되었습니다. 다시 로그인해 주세요.')
  }, [])
  const logout = useCallback(() => {
    setSession(null)
    setNotice('로그아웃되었습니다.')
  }, [])

  useEffect(() => {
    if (!session) return
    const expiresAt = Date.parse(session.expiresAt)
    let timeout: number
    function checkExpiry() {
      window.clearTimeout(timeout)
      const remaining = expiresAt - Date.now()
      if (remaining <= 0) expire()
      else timeout = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_000_000))
    }
    checkExpiry()
    window.addEventListener('focus', checkExpiry)
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('focus', checkExpiry)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [expire, session])

  if (!session) return <Login notice={notice} onLogin={setSession} />

  return (
    <Snackbar.RootProvider>
      <AdminHeader name={session.admin.name} onLogout={logout} />
      <AdminWorkspace accessToken={session.accessToken} onUnauthorized={expire} />
      <Snackbar.Region><Snackbar.Renderer /></Snackbar.Region>
    </Snackbar.RootProvider>
  )
}
