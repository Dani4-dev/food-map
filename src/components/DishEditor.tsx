import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import countries from '../data/countries.json'
import { supabase } from '../services/supabaseClient'
import type { DatabaseDish, LocalizedText } from '../types/food'
import './DishEditor.css'

type JsonObject = Record<string, unknown>

const countryCodes = new Set(countries.map((country) => country.alpha3))

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseLocalized(value: unknown): LocalizedText {
  if (value === undefined || value === null) return {}
  if (!isObject(value)) throw new Error('invalidStructure')
  const result: LocalizedText = {}
  for (const language of ['en', 'ja'] as const) {
    const text = value[language]
    if (text !== undefined && typeof text !== 'string') {
      throw new Error('invalidStructure')
    }
    if (typeof text === 'string' && text.trim()) result[language] = text.trim()
  }
  return result
}

function parseDishJson(content: string): DatabaseDish {
  const parsed: unknown = JSON.parse(content)
  if (!isObject(parsed)) throw new Error('invalidStructure')

  const name = parseLocalized(parsed.name)
  if (!name.en && !name.ja) throw new Error('missingName')
  const origin = parsed.origin
  if (!isObject(origin)) throw new Error('invalidStructure')

  const country =
    typeof origin.country === 'string'
      ? origin.country.trim().toUpperCase()
      : ''
  if (!countryCodes.has(country)) throw new Error('invalidCountry')

  const originText = (key: 'region' | 'city') => {
    const value = origin[key]
    if (value !== undefined && typeof value !== 'string') {
      throw new Error('invalidStructure')
    }
    return typeof value === 'string' ? value.trim() : ''
  }

  let recipe: DatabaseDish['recipe'] = {}
  const rawRecipe = parsed.recipe
  if (rawRecipe !== undefined && rawRecipe !== null) {
    if (!isObject(rawRecipe)) throw new Error('invalidStructure')
    recipe = {
      ingredients: parseLocalized(rawRecipe.ingredients),
      preparation: parseLocalized(rawRecipe.preparation),
    }
  }

  if (parsed.id !== undefined && typeof parsed.id !== 'string') {
    throw new Error('invalidStructure')
  }

  return {
    id:
      typeof parsed.id === 'string' && parsed.id.trim()
        ? parsed.id.trim()
        : crypto.randomUUID(),
    name,
    description: parseLocalized(parsed.description),
    origin: {
      country,
      region: originText('region'),
      city: originText('city'),
    },
    recipe,
  }
}

function storageSlug(value: string) {
  return (
    value
      .normalize('NFKC')
      .trim()
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'dish'
  )
}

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
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const [editorTab, setEditorTab] = useState<'create' | 'edit'>('create')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signedIn, setSignedIn] = useState(false)
  const [newDish, setNewDish] = useState<DatabaseDish>(blankDish)
  const [editingDish, setEditingDish] = useState<DatabaseDish>(blankDish)
  const [selectedEditId, setSelectedEditId] = useState<string | null>(null)
  const dish = editorTab === 'create' ? newDish : editingDish
  const setDish = editorTab === 'create' ? setNewDish : setEditingDish
  const [countrySearch, setCountrySearch] = useState('')
  const [dishQuery, setDishQuery] = useState('')
  const [dishPickerOpen, setDishPickerOpen] = useState(false)
  const [jsonInput, setJsonInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(false)
  const editorRef = useRef<HTMLDivElement>(null)
  const locale = i18n.language.startsWith('ja') ? 'ja' : 'en'
  const displayNames = new Intl.DisplayNames([locale], { type: 'region' })
  const countryOptions = countries.map((country) => ({
    ...country,
    displayName: displayNames.of(country.alpha2) ?? country.name,
  }))
  const selectedCountry = countryOptions.find(
    (country) => country.alpha3 === dish.origin.country,
  )

  const matchingDishes = dishes
    .filter((item) => {
      const query = dishQuery.normalize('NFKC').trim().toLocaleLowerCase()
      if (!query) return true
      return [item.name.en, item.name.ja, item.id].some((name) =>
        name?.normalize('NFKC').toLocaleLowerCase().includes(query),
      )
    })
    .sort((a, b) =>
      (a.name.en ?? a.name.ja ?? '').localeCompare(b.name.en ?? b.name.ja ?? ''),
    )
    .slice(0, 8)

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

  useEffect(() => {
    if (!open) return
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!editorRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer)
  }, [open])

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
    setMessageIsError(Boolean(error))
    setBusy(false)
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (!dish.name.en?.trim() && !dish.name.ja?.trim()) {
      setMessage(t('editor.nameRequired'))
      return
    }
    if (!countryCodes.has(dish.origin.country)) {
      setMessage(t('editor.countryRequired'))
      setMessageIsError(true)
      return
    }
    setBusy(true)
    setMessage('')
    setMessageIsError(false)
    const { error } = await supabase.from('dishes').upsert({
      ...dish,
      updated_at: new Date().toISOString(),
    })
    if (error) {
      setMessage(error.message)
      setMessageIsError(true)
    }
    else {
      onChange(dish)
      setDishQuery(dish.name.en || dish.name.ja || '')
      setMessage(t('editor.saved'))
    }
    setBusy(false)
  }

  async function uploadImage(file?: File) {
    if (!supabase || !file) return
    setBusy(true)
    const title = dish.name.en || dish.name.ja || 'dish'
    const safeId = dish.id.replace(/[^a-zA-Z0-9-]/g, '-')
    const extension = file.name.split('.').pop()?.toLocaleLowerCase() || 'img'
    const path = `${safeId}/${storageSlug(title)}-${safeId}.${extension}`
    const { error } = await supabase.storage
      .from('dish-images')
      .upload(path, file, { upsert: true })
    if (error) {
      setMessage(error.message)
      setMessageIsError(true)
    }
    else {
      const { data } = supabase.storage.from('dish-images').getPublicUrl(path)
      setDish((current) => ({ ...current, image: data.publicUrl }))
      setMessage(t('editor.imageUploaded'))
      setMessageIsError(false)
    }
    setBusy(false)
  }

  async function removeDish() {
    if (!supabase || !dish.id || !window.confirm(t('editor.confirmDelete'))) return
    setBusy(true)
    const { error } = await supabase.from('dishes').delete().eq('id', dish.id)
    if (error) {
      setMessage(error.message)
      setMessageIsError(true)
    }
    else {
      onChange(null, dish.id)
      setEditingDish(blankDish())
      setSelectedEditId(null)
      setDishQuery('')
      setMessage(t('editor.deleted'))
    }
    setBusy(false)
  }

  function chooseDish(selected: DatabaseDish) {
    setEditingDish(structuredClone(selected))
    setSelectedEditId(selected.id)
    setDishQuery(selected.name.en || selected.name.ja || '')
    setDishPickerOpen(false)
    setMessage('')
    setMessageIsError(false)
  }

  async function importJson() {
    if (!supabase) return
    setMessage('')
    setMessageIsError(false)
    let imported: DatabaseDish
    try {
      imported = parseDishJson(jsonInput)
    } catch (error) {
      const key =
        error instanceof SyntaxError
          ? 'invalidJson'
          : error instanceof Error
            ? error.message
            : 'invalidJson'
      setMessage(t(`editor.${key}`))
      setMessageIsError(true)
      return
    }

    if (dishes.some((item) => item.id === imported.id)) {
      setMessage(t('editor.duplicateId'))
      setMessageIsError(true)
      return
    }

    setBusy(true)
    const { error } = await supabase.from('dishes').insert(imported)
    if (error) {
      setMessage(error.message)
      setMessageIsError(true)
    } else {
      onChange(imported)
      setEditingDish(imported)
      setSelectedEditId(imported.id)
      setDishQuery(imported.name.en || imported.name.ja || '')
      setJsonInput('')
      setEditorTab('edit')
      setMessage(t('editor.jsonImported'))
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

  const dishForm = (isEditing: boolean) => (
    <form className="editor-form" onSubmit={(event) => void save(event)}>
      {field('name', t('editor.name'))}
      {field('description', t('editor.description'), true)}
      <div className="editor-origin">
        <label>
          {t('editor.country')}
          <input
            list="editor-country-options"
            autoComplete="off"
            required
            placeholder={t('editor.selectCountry')}
            value={selectedCountry?.displayName ?? countrySearch}
            onChange={(event) => {
              const value = event.target.value
              const normalized = value.normalize('NFKC').trim().toLocaleLowerCase(locale)
              const selected = countryOptions.find((country) =>
                [country.displayName, country.name, country.alpha2, country.alpha3]
                  .some((name) =>
                    name.normalize('NFKC').trim().toLocaleLowerCase(locale) === normalized,
                  ),
              )
              setCountrySearch(value)
              setDish((current) => ({
                ...current,
                origin: {
                  ...current.origin,
                  country: selected?.alpha3 ?? '',
                },
              }))
            }}
          />
          <datalist id="editor-country-options">
            {countryOptions.map((country) => (
              <option key={country.alpha3} value={country.displayName} />
            ))}
          </datalist>
          <small className="editor-field-hint">{t('editor.countryCodeAuto')}</small>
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
        {isEditing && selectedEditId && (
          <button
            disabled={busy}
            type="button"
            onClick={() => void removeDish()}
          >
            {t('editor.delete')}
          </button>
        )}
      </div>
    </form>
  )

  return (
    <div className="editor-entry" ref={editorRef}>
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
            <>
              <div className="editor-tabs" role="tablist" aria-label={t('editor.title')}>
                <button
                  id="editor-create-tab"
                  type="button"
                  role="tab"
                  aria-selected={editorTab === 'create'}
                  aria-controls="editor-create-panel"
                  onClick={() => setEditorTab('create')}
                >
                  {t('editor.createTab')}
                </button>
                <button
                  id="editor-edit-tab"
                  type="button"
                  role="tab"
                  aria-selected={editorTab === 'edit'}
                  aria-controls="editor-edit-panel"
                  onClick={() => setEditorTab('edit')}
                >
                  {t('editor.editTab')}
                </button>
              </div>

              {editorTab === 'create' && (
                <div id="editor-create-panel" role="tabpanel" aria-labelledby="editor-create-tab">
                  <details className="editor-json-import">
                    <summary>{t('editor.jsonTitle')}</summary>
                    <p>{t('editor.jsonHelp')}</p>
                    <textarea
                      rows={9}
                      spellCheck={false}
                      value={jsonInput}
                      placeholder={t('editor.jsonPlaceholder')}
                      onChange={(event) => setJsonInput(event.target.value)}
                    />
                    <button
                      type="button"
                      disabled={busy || !jsonInput.trim()}
                      onClick={() => void importJson()}
                    >
                      {busy ? t('editor.working') : t('editor.jsonImport')}
                    </button>
                  </details>
                  {dishForm(false)}
                </div>
              )}

              {editorTab === 'edit' && (
                <div id="editor-edit-panel" role="tabpanel" aria-labelledby="editor-edit-tab">
                  <div
                    className="editor-dish-picker"
                    onBlur={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) {
                        setDishPickerOpen(false)
                      }
                    }}
                  >
                    <label htmlFor="editor-dish-search">{t('editor.chooseDish')}</label>
                    <input
                      id="editor-dish-search"
                      type="search"
                      role="combobox"
                      autoComplete="off"
                      aria-autocomplete="list"
                      aria-expanded={dishPickerOpen}
                      aria-controls="editor-dish-options"
                      value={dishQuery}
                      placeholder={t('editor.searchDish')}
                      onFocus={() => setDishPickerOpen(true)}
                      onChange={(event) => {
                        setDishQuery(event.target.value)
                        setSelectedEditId(null)
                        setDishPickerOpen(true)
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setDishPickerOpen(false)
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          const query = dishQuery.normalize('NFKC').trim().toLocaleLowerCase()
                          const exactMatch = dishes.find((item) =>
                            [item.name.en, item.name.ja].some(
                              (name) => name?.normalize('NFKC').trim().toLocaleLowerCase() === query,
                            ),
                          )
                          if (exactMatch) chooseDish(exactMatch)
                        }
                      }}
                    />
                    {dishPickerOpen && (
                      <div
                        id="editor-dish-options"
                        className="editor-dish-options"
                        role="listbox"
                      >
                        {matchingDishes.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={item.id === selectedEditId}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => chooseDish(item)}
                          >
                            <span>{item.name.en || item.name.ja || item.id}</span>
                            {item.name.en && item.name.ja && <small>{item.name.ja}</small>}
                          </button>
                        ))}
                        {dishQuery.trim() && matchingDishes.length === 0 && (
                          <p>{t('editor.noMatches')}</p>
                        )}
                      </div>
                    )}
                  </div>
                  {selectedEditId ? (
                    <div className="editor-selected-dish">{dishForm(true)}</div>
                  ) : (
                    <p className="editor-select-hint">{t('editor.selectDishHint')}</p>
                  )}
                </div>
              )}
            </>
          )}
          {message && (
            <p
              className={messageIsError ? 'editor-message is-error' : 'editor-message'}
              role="status"
            >
              {message}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
