import { useEffect, useState, type FormEvent } from 'react'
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
        {(status === 'success' || status === 'signed-out') && (
          <a className="invite-return" href={homeUrl}>
            {t(status === 'success' ? 'passwordChange.return' : 'passwordChange.signIn')}
          </a>
        )}
      </section>
    </main>
  )
}
