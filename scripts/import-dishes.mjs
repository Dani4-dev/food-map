import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../DishEditor/dishes/', import.meta.url))
const projectUrl = process.env.VITE_SUPABASE_URL
const apiKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!projectUrl || !apiKey) {
  throw new Error(
    'Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.',
  )
}

async function collectJsonFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) return collectJsonFiles(path)
      return entry.name.toLowerCase().endsWith('.json') ? [path] : []
    }),
  )
  return nested.flat()
}

const files = await collectJsonFiles(root)
const rows = await Promise.all(
  files.map(async (file) => {
    const dish = JSON.parse(await readFile(file, 'utf8'))
    if (!dish.id || !dish.origin?.country || !dish.name) {
      throw new Error(`Dish record is missing required fields: ${file}`)
    }
    return {
      id: dish.id,
      name: dish.name,
      description: dish.description ?? {},
      origin: dish.origin,
      recipe: dish.recipe ?? {},
      image: dish.image ?? null,
    }
  }),
)

for (let offset = 0; offset < rows.length; offset += 100) {
  const response = await fetch(
    `${projectUrl}/rest/v1/dishes?on_conflict=id`,
    {
      method: 'POST',
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(rows.slice(offset, offset + 100)),
    },
  )
  if (!response.ok) {
    throw new Error(
      `Import failed (${response.status}): ${await response.text()}`,
    )
  }
  console.log(`Imported ${Math.min(offset + 100, rows.length)} of ${rows.length}`)
}
