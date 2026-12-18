// Overlay layouts: which blocks the in-game overlay shows, and in what order.
// settings.json keeps the shown block ids, top to bottom, as overlay.blocks.

/** Every block, in the overlay's default order, with its label. The system name above them is fixed. */
export const BLOCKS = {
  warnings: 'Warnings',
  compass: 'Compass',
  fuel: 'Fuel',
  cargo: 'Cargo',
  legal: 'Legal',
  jump: 'Next jump',
  route: 'Route',
  mission: 'Mission',
  sample: 'Sample',
  bio: 'Bio',
  unbanked: 'Unbanked'
} as const

export type BlockId = keyof typeof BLOCKS

export const BLOCK_IDS = Object.keys(BLOCKS) as readonly BlockId[]

/** Default is every block in the default order: a player with nothing saved sees no change. */
export const PRESETS: readonly { name: string; blocks: readonly BlockId[] }[] = [
  { name: 'Default', blocks: BLOCK_IDS },
  { name: 'Exploring', blocks: ['warnings', 'compass', 'fuel', 'jump', 'route', 'sample', 'bio', 'unbanked'] },
  { name: 'Combat', blocks: ['warnings', 'fuel', 'legal', 'mission', 'unbanked'] },
  { name: 'Mining', blocks: ['warnings', 'cargo', 'fuel', 'mission', 'legal'] }
]

const isBlock = (x: unknown): x is BlockId => typeof x === 'string' && (BLOCK_IDS as readonly string[]).includes(x)

/** A saved or sent layout made safe: known ids only, each once, in the given order. Anything but a list gives the default. */
export function sanitizeLayout(x: unknown): BlockId[] {
  if (!Array.isArray(x)) return [...BLOCK_IDS]
  const out: BlockId[] = []
  for (const id of x) if (isBlock(id) && !out.includes(id)) out.push(id)
  return out
}

/** The preset with exactly these blocks in this order, if there is one. */
export function presetOf(blocks: readonly string[]): string | undefined {
  return PRESETS.find((p) => p.blocks.length === blocks.length && p.blocks.every((id, i) => id === blocks[i]))?.name
}
