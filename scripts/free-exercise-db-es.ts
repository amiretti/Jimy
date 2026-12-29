/**
 * Pasa un ejercicio de free-exercise-db (en inglés) a una fila del catálogo en español.
 * El nombre sale de la tabla versionada `data/free-exercise-db.es.json` (id del dataset → nombre), que se corrige a
 * mano; el nombre en inglés queda como alias para que la búsqueda en inglés siga funcionando. Las instrucciones
 * quedan en inglés: la app todavía no las muestra.
 */

export interface FreeExercise {
  readonly id: string
  readonly name: string
  readonly equipment: string | null
  readonly category: string
  readonly primaryMuscles: readonly string[]
  readonly secondaryMuscles: readonly string[]
  readonly instructions: readonly string[]
}

type LoadType = 'kg' | 'band' | 'bodyweight' | 'time' | 'none'

/** Los 17 grupos musculares del dataset. */
export const MUSCLES: Readonly<Record<string, string>> = {
  abdominals: 'abdominales',
  abductors: 'abductores',
  adductors: 'aductores',
  biceps: 'bíceps',
  calves: 'gemelos',
  chest: 'pecho',
  forearms: 'antebrazos',
  glutes: 'glúteos',
  hamstrings: 'isquiotibiales',
  lats: 'dorsales',
  'lower back': 'zona lumbar',
  'middle back': 'espalda media',
  neck: 'cuello',
  quadriceps: 'cuádriceps',
  shoulders: 'hombros',
  traps: 'trapecios',
  triceps: 'tríceps',
}

/** Los 12 equipamientos del dataset. */
export const EQUIPMENT: Readonly<Record<string, string>> = {
  bands: 'bandas',
  barbell: 'barra',
  'body only': 'peso corporal',
  cable: 'polea',
  dumbbell: 'mancuernas',
  'e-z curl bar': 'barra W',
  'exercise ball': 'pelota suiza',
  'foam roll': 'rodillo de espuma',
  kettlebells: 'pesa rusa',
  machine: 'máquina',
  'medicine ball': 'pelota medicinal',
  other: 'otro',
}

function loadTypeFor(e: FreeExercise): LoadType {
  if (e.category === 'stretching') return 'time'
  if (e.equipment === 'bands') return 'band'
  if (e.equipment === 'body only' || e.equipment === null) return 'bodyweight'
  return 'kg'
}

/** Del nombre en inglés: es la identidad de la fila, así que no cambia con la traducción. */
function toSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** La fila para `exercises`, y si el nombre estaba traducido (si no, queda en inglés y el import lo avisa). */
export function toCatalogRow(e: FreeExercise, names: Readonly<Record<string, string>>) {
  const spanish = names[e.id]
  return {
    translated: spanish !== undefined,
    row: {
      name: spanish ?? e.name,
      slug: `fedb-${toSlug(e.name)}`,
      aliases: [e.name],
      muscle_groups: [...e.primaryMuscles, ...e.secondaryMuscles].map((m) => MUSCLES[m] ?? m),
      equipment: e.equipment === null ? null : (EQUIPMENT[e.equipment] ?? e.equipment),
      default_load_type: loadTypeFor(e),
      instructions: e.instructions.join('\n'),
      images: [] as string[],
      source: 'free-exercise-db',
      source_id: e.id,
      license: 'Unlicense',
    },
  }
}
