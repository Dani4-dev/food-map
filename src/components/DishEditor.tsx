import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../services/supabaseClient'
import type { DatabaseDish } from '../types/food'
import './DishEditor.css'

const blankDish = (): DatabaseDish => ({
  id: crypto.randomUUID(),
  name: { en: '', ja: '' },
  description: { en: '', ja: '' },
  origin: { country: 'JPN', region: '', city: '' },
  recipe: {
    ingredients: { en: '', ja: '' },
    preparation: { en: '', ja: '' },
  },
})

export function DishEditor({
  dishes,
  onChange,
}: {
  dishes: DatabaseDish[]
  onChange: (dish: DatabaseDish | null, deletedId?: string) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [dish, setDish] = useState<DatabaseDish>(blankDish)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setSignedIn(Boolean(data.session))
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session))
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function setLocalized(
    section: 'name' | 'description' | 'ingredients' | 'preparation',
    language: 'en' | 'ja',
    value: string,
  ) {
    setDish((current) => {
      if (section === 'name' || section === 'description') {
        return {
          ...current,
          [section]: { ...current[section], [language]: value },
        }
      }
      return {
        ...current,
        recipe: {
          ...current.recipe,
          [section]: { ...current.recipe?.[section], [language]: value },
        },
      }
    })
  }

  async function signIn(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setMessage(error?.message ?? '')
    setBusy(false)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (!dish.name.en?.trim() && !dish.name.ja?.trim()) {
      setMessage(t('editor.nameRequired'))
      return
    }
    setBusy(true)
    setMessage('')
    const { error } = await supabase.from('dishes').upsert({
      ...dish,
      updated_at: new Date().toISOString(),
    })
    if (error) setMessage(error.message)
    else {
      onChange(dish)
      setMessage(t('editor.saved'))
    }
    setBusy(false)
  }

  async function uploadImage(file?: File) {
    if (!supabase || !file) return
    setBusy(true)
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-')
    const path = `${dish.id}/${Date.now()}-${safeName}`
    const { error } = await supabase.storage
      .from('dish-images')
      .upload(path, file, { upsert: true })
    if (error) setMessage(error.message)
    else {
      const { data } = supabase.storage.from('dish-images').getPublicUrl(path)
      setDish((current) => ({ ...current, image: data.publicUrl }))
      setMessage(t('editor.imageUploaded'))
    }
    setBusy(false)
  }

  async function removeDish() {
    if (!supabase || !dish.id || !window.confirm(t('editor.confirmDelete'))) return
    setBusy(true)
    const { error } = await supabase.from('dishes').delete().eq('id', dish.id)
    if (error) setMessage(error.message)
    else {
      onChange(null, dish.id)
      setDish(blankDish())
      setMessage(t('editor.deleted'))
    }
    setBusy(false)
  }

  const field = (
    section: 'name' | 'description' | 'ingredients' | 'preparation',
    label: string,
    multiline = false,
  ) => (
    <fieldset className="editor-localized">
      <legend>{label}</legend>
      {(['en', 'ja'] as const).map((language) => {
        const value =
          section === 'name' || section === 'description'
            ? dish[section]?.[language] ?? ''
            : dish.recipe?.[section]?.[language] ?? ''
        return (
          <label key={language}>
            <span>{language === 'en' ? 'English' : '日本語'}</span>
            {multiline ? (
              <textarea
                rows={3}
                value={value}
                onChange={(event) =>
                  setLocalized(section, language, event.target.value)
                }
              />
            ) : (
              <input
                value={value}
                onChange={(event) =>
                  setLocalized(section, language, event.target.value)
                }
              />
            )}
          </label>
        )
      })}
    </fieldset>
  )

  return (
    <div className="editor-entry">
      <button
        className="editor-toggle"
        type="button"
        onClick={() => setOpen((value) => !value)}
      >
        {t('editor.open')}
      </button>
      {open && (
        <section className="editor-panel" aria-label={t('editor.title')}>
          <div className="editor-heading">
            <h2>{t('editor.title')}</h2>
            {signedIn && (
              <button
                type="button"
                onClick={() => void supabase?.auth.signOut()}
              >
                {t('editor.signOut')}
              </button>
            )}
          </div>
          {!signedIn ? (
            <form className="editor-login" onSubmit={(event) => void signIn(event)}>
              <label>
                {t('editor.email')}
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                {t('editor.password')}
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              <button disabled={busy || !supabase}>
                {busy ? t('editor.working') : t('editor.signIn')}
              </button>
              <p>{t('editor.noPublicSignup')}</p>
            </form>
          ) : (
            <form className="editor-form" onSubmit={(event) => void save(event)}>
              <label>
                {t('editor.chooseDish')}
                <select
                  value={dishes.some((item) => item.id === dish.id) ? dish.id : ''}
                  onChange={(event) => {
                    const selected = dishes.find(
                      (item) => item.id === event.target.value,
                    )
                    setDish(selected ? structuredClone(selected) : blankDish())
                    setMessage('')
                  }}
                >
                  <option value="">{t('editor.newDish')}</option>
                  {[...dishes]
                    .sort((a, b) => (a.name.en ?? '').localeCompare(b.name.en ?? ''))
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name.en || item.name.ja || item.id}
                      </option>
                    ))}
                </select>
              </label>
              {field('name', t('editor.name'))}
              {field('description', t('editor.description'), true)}
              <div className="editor-origin">
                <label>
                  {t('editor.countryCode')}
                  <input
                    required
                    maxLength={3}
                    pattern="[A-Za-z]{3}"
                    value={dish.origin.country}
                    onChange={(event) =>
                      setDish((current) => ({
                        ...current,
                        origin: {
                          ...current.origin,
                          country: event.target.value.toUpperCase(),
                        },
                      }))
                    }
                  />
                </label>
                <label>
                  {t('editor.region')}
                  <input
                    value={dish.origin.region ?? ''}
                    onChange={(event) =>
                      setDish((current) => ({
                        ...current,
                        origin: { ...current.origin, region: event.target.value },
                      }))
                    }
                  />
                </label>
                <label>
                  {t('editor.city')}
                  <input
                    value={dish.origin.city ?? ''}
                    onChange={(event) =>
                      setDish((current) => ({
                        ...current,
                        origin: { ...current.origin, city: event.target.value },
                      }))
                    }
                  />
                </label>
              </div>
              {field('ingredients', t('editor.ingredients'), true)}
              {field('preparation', t('editor.preparation'), true)}
              <label>
                {t('editor.image')}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => void uploadImage(event.target.files?.[0])}
                />
              </label>
              {dish.image && (
                <img className="editor-image-preview" src={dish.image} alt="" />
              )}
              <div className="editor-actions">
                <button disabled={busy} type="submit">
                  {busy ? t('editor.working') : t('editor.save')}
                </button>
                {dishes.some((item) => item.id === dish.id) && (
                  <button disabled={busy} type="button" onClick={() => void removeDish()}>
                    {t('editor.delete')}
                  </button>
                )}
              </div>
            </form>
          )}
          {message && <p className="editor-message" role="status">{message}</p>}
        </section>
      )}
    </div>
  )
}
