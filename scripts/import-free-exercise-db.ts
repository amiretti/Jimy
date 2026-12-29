/**
 * Importa el catálogo de free-exercise-db (Unlicense) a la tabla `exercises`.
 * Solo datos: la fase 1 no usa imágenes.
 *
 * Uso (requiere la service role key, nunca la subas al repo):
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node --experimental-strip-types scripts/import-free-exercise-db.ts
 *
 * Nombre, grupos musculares y equipamiento van en español (ver free-exercise-db-es.ts); el nombre en inglés queda
 * como alias. Si el dataset trae un ejercicio que no está en la tabla de nombres, entra en inglés y se avisa.
 */
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { toCatalogRow, type FreeExercise } from './free-exercise-db-es.ts'

const SOURCE_URL = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json'
const NAMES = JSON.parse(readFileSync(new URL('./data/free-exercise-db.es.json', import.meta.url), 'utf8')) as Record<string, string>

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY')

  const response = await fetch(SOURCE_URL)
  if (!response.ok) throw new Error(`No se pudo descargar el dataset: ${response.status}`)
  const data = (await response.json()) as FreeExercise[]

  const mapped = data.map((e) => ({ id: e.id, ...toCatalogRow(e, NAMES) }))
  const untranslated = mapped.filter((m) => !m.translated).map((m) => m.id)
  if (untranslated.length > 0) console.warn(`Sin traducción (quedan en inglés): ${untranslated.join(', ')}`)
  const rows = mapped.map((m) => m.row)

  const db = createClient(url, key, { auth: { persistSession: false } })
  const BATCH = 200
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await db.from('exercises').upsert(rows.slice(i, i + BATCH), { onConflict: 'source,source_id' })
    if (error) throw new Error(error.message)
  }
  console.log(`Importados ${rows.length} ejercicios de free-exercise-db.`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
