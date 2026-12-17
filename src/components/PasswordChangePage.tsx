import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../services/supabaseClient'
import './InviteAcceptancePage.css'

export function isPasswordChangeUrl() {
  return new URLSearchParams(window.location.search).get('change-password') === '1'
}

type Status = 'loading' | 'ready' | 'saving' | 'success' | 'signed-out'

export function PasswordChangePage() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<Status>('loading')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [loginOpen, setLoginOpen] = useState(false)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginBusy, setLoginBusy] = useState(false)
  const [loginError, setLoginError] = useState('')
  const loginDialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!loginOpen) return
    const dialog = loginDialogRef.current
    const previous = document.activeElement as HTMLElement | null
    dialog?.showModal()
    return () => {
      dialog?.close()
      previous?.focus()
    }
  }, [loginOpen])

  useEffect(() => {
    if (!supabase) {
      setErrorMessage(t('passwordChange.configError'))
      setStatus('signed-out')
      return
    }

    let active = true
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!active) return
        if (session?.user.email) {
          setEmail(session.user.email)
          setStatus((current) => current === 'success' ? current : 'ready')
        } else {
          setStatus('signed-out')
        }
      },
    )

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      const userEmail = data.session?.user.email
      if (error || !userEmail) {
        setStatus('signed-out')
        return
      }
      setEmail(userEmail)
      setStatus('ready')
    })

    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [t])

  async function changePassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (password.length < 8) {
      setErrorMessage(t('passwordChange.tooShort'))
      return
    }
    if (password !== confirmation) {
      setErrorMessage(t('passwordChange.mismatch'))
      return
    }

    setErrorMessage('')
    setStatus('saving')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) {
      setErrorMessage(error.message)
      setStatus('ready')
      return
    }
    setPassword('')
    setConfirmation('')
    setStatus('success')
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setLoginBusy(true)
    setLoginError('')
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: loginPassword,
      })
      if (error) {
        setLoginError(error.message)
        return
      }
      setLoginPassword('')
      setLoginOpen(false)
    } catch (error) {
      setLoginError(
        error instanceof Error ? error.message : t('passwordChange.loginError'),
      )
    } finally {
      setLoginBusy(false)
    }
  }

  const homeUrl = import.meta.env.BASE_URL

  return (
    <main className="invite-page">
      <section className="invite-card">
        <a className="invite-brand" href={homeUrl}>
          Food<span>Map</span>
        </a>
        <p className="invite-eyebrow">{t('passwordChange.eyebrow')}</p>
        <h1>{t(status === 'success' ? 'passwordChange.successTitle' : 'passwordChange.title')}</h1>

        {status === 'loading' && <p role="status">{t('passwordChange.loading')}</p>}

        {status === 'ready' && (
          <form className="invite-form" onSubmit={(event) => void changePassword(event)}>
            <label>
              {t('passwordChange.email')}
              <input type="email" value={email} readOnly />
            </label>
            <label>
              {t('passwordChange.newPassword')}
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label>
              {t('passwordChange.confirmPassword')}
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <button type="submit">{t('passwordChange.submit')}</button>
          </form>
        )}

        {status === 'saving' && <p role="status">{t('passwordChange.saving')}</p>}
        {status === 'success' && (
          <p className="invite-success-copy">{t('passwordChange.successCopy')}</p>
        )}
        {errorMessage && <p className="invite-error" role="alert">{errorMessage}</p>}
        {status === 'success' && (
          <a className="invite-return" href={homeUrl}>
            {t('passwordChange.return')}
          </a>
        )}
        {status === 'signed-out' && supabase && (
          <button
            className="invite-return"
            type="button"
            onClick={() => {
              setLoginEmail(email)
              setLoginError('')
              setLoginOpen(true)
            }}
          >
            {t('passwordChange.signIn')}
          </button>
        )}
      </section>
      <dialog
        ref={loginDialogRef}
        className="password-login-dialog"
        aria-labelledby="password-login-title"
        onCancel={() => setLoginOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setLoginOpen(false)
        }}
      >
        <section className="password-login-card">
          <button
            className="password-login-close"
            type="button"
            aria-label={t('passwordChange.close')}
            onClick={() => setLoginOpen(false)}
          >
            ×
          </button>
          <h2 id="password-login-title">{t('passwordChange.loginTitle')}</h2>
          <form
            className="invite-form"
            onSubmit={(event) => void signIn(event)}
          >
            <label>
              {t('editor.email')}
              <input
                type="email"
                autoComplete="username"
                required
                value={loginEmail}
                onChange={(event) => setLoginEmail(event.target.value)}
              />
            </label>
            <label>
              {t('editor.password')}
              <input
                type="password"
                autoComplete="current-password"
                required
                value={loginPassword}
                onChange={(event) => setLoginPassword(event.target.value)}
              />
            </label>
            <button type="submit" disabled={loginBusy}>
              {loginBusy ? t('editor.working') : t('editor.signIn')}
            </button>
          </form>
          {loginError && <p className="invite-error" role="alert">{loginError}</p>}
        </section>
      </dialog>
    </main>
  )
}
