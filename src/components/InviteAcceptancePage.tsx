import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../services/supabaseClient'
import './InviteAcceptancePage.css'

export function isInviteAcceptanceUrl() {
  const query = new URLSearchParams(window.location.search)
  const fragment = new URLSearchParams(window.location.hash.slice(1))
  return (
    query.get('invite') === '1' ||
    (query.get('type') === 'invite' && query.has('token_hash')) ||
    fragment.get('type') === 'invite'
  )
}

type Status = 'loading' | 'ready' | 'saving' | 'success' | 'error'

export function InviteAcceptancePage() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<Status>('loading')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!supabase) {
      setStatus('error')
      setErrorMessage(t('invite.configError'))
      return
    }

    let active = true
    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const invitedEmail = session?.user.email
        if (active && invitedEmail) {
          setEmail(invitedEmail)
          setStatus((current) => current === 'success' ? current : 'ready')
        }
      },
    )

    const params = new URLSearchParams(window.location.search)
    const tokenHash = params.get('token_hash')
    const inviteType = params.get('type')

    if (tokenHash && inviteType === 'invite') {
      const cleanUrl = new URL(window.location.href)
      cleanUrl.searchParams.delete('token_hash')
      cleanUrl.searchParams.delete('type')
      cleanUrl.searchParams.set('invite', '1')
      window.history.replaceState({}, document.title, cleanUrl.toString())

      void supabase.auth
        .verifyOtp({ token_hash: tokenHash, type: 'invite' })
        .then(({ data, error }) => {
          if (!active) return
          const invitedEmail = data.user?.email ?? data.session?.user.email
          if (error || !invitedEmail) {
            setErrorMessage(error?.message || t('invite.invalid'))
            setStatus('error')
            return
          }
          setEmail(invitedEmail)
          setStatus('ready')
        })
    } else {
      void supabase.auth.getSession().then(({ data, error }) => {
        if (!active) return
        const invitedEmail = data.session?.user.email
        if (error || !invitedEmail) {
          setErrorMessage(t('invite.invalid'))
          setStatus('error')
          return
        }
        setEmail(invitedEmail)
        setStatus('ready')
      })
    }

    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [t])

  async function setNewPassword(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (password.length < 8) {
      setErrorMessage(t('invite.passwordTooShort'))
      setStatus('ready')
      return
    }
    if (password !== confirmation) {
      setErrorMessage(t('invite.passwordMismatch'))
      setStatus('ready')
      return
    }

    setStatus('saving')
    setErrorMessage('')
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

  return (
    <main className="invite-page">
      <section className="invite-card">
        <a className="invite-brand" href="/">
          Food<span>Map</span>
        </a>
        <p className="invite-eyebrow">{t('invite.eyebrow')}</p>
        <h1>{t(status === 'success' ? 'invite.successTitle' : 'invite.title')}</h1>

        {status === 'loading' && <p role="status">{t('invite.loading')}</p>}

        {status === 'ready' && (
          <form className="invite-form" onSubmit={(event) => void setNewPassword(event)}>
            <label>
              {t('invite.email')}
              <input type="email" value={email} readOnly />
            </label>
            <label>
              {t('invite.password')}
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
              {t('invite.confirmPassword')}
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
              />
            </label>
            <button type="submit">{t('invite.submit')}</button>
          </form>
        )}

        {status === 'saving' && <p role="status">{t('invite.saving')}</p>}
        {status === 'success' && (
          <p className="invite-success-copy">{t('invite.successCopy')}</p>
        )}
        {errorMessage && <p className="invite-error" role="alert">{errorMessage}</p>}
        {status === 'success' && (
          <a className="invite-return" href="/">{t('invite.return')}</a>
        )}
        {status === 'error' && <a className="invite-return" href="/">{t('invite.return')}</a>}
      </section>
    </main>
  )
}
