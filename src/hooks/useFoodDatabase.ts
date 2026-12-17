import { useEffect, useState } from 'react'
import { foodDatabase as localFoodDatabase } from '../data/foodDatabase'
import { canonicalCountryCode } from '../i18n/regionNames'
import { supabase, supabaseConfigured } from '../services/supabaseClient'
import type { DatabaseDish } from '../types/food'

export function useFoodDatabase() {
  const [dishes, setDishes] = useState(localFoodDatabase)
  const [isLoading, setIsLoading] = useState(supabaseConfigured)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('dishes')
      .select('id,name,description,origin,recipe,image')
      .order('id')
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) {
          setError(loadError.message)
        } else {
          setDishes(
            ((data ?? []) as DatabaseDish[]).map((dish) => ({
              ...dish,
              origin: {
                ...dish.origin,
                country: canonicalCountryCode(dish.origin.country),
              },
            })),
          )
        }
        setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return { dishes, setDishes, isLoading, error }
}
