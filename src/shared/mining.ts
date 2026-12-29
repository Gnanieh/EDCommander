import { commodityName, own } from './names'
import type { MiningRun } from './types'

export interface MiningTotals {
  tonnes: number
  /** Tonnes per hour; undefined when no time was measured. */
  rate?: number
  /** Most tonnes first. `worth` is undefined for a commodity you've never sold. */
  goods: { name: string; label: string; tonnes: number; worth?: number }[]
  /** Worth of the goods with a price; undefined when none has one. */
  worth?: number
}

/** A session's mining, valued at the prices you last sold for (`CommanderState.sellPrices`). */
export function miningTotals(m: MiningRun, prices: Record<string, number>): MiningTotals {
  const tonnes = m.refined.reduce((a, x) => a + x.tonnes, 0)
  const goods = m.refined
    .map((x) => {
      const price = own(prices, x.name)
      return { ...x, label: commodityName(x.name), worth: price != null ? x.tonnes * price : undefined }
    })
    .sort((a, b) => b.tonnes - a.tonnes)
  const priced = goods.filter((x) => x.worth != null)
  return {
    tonnes,
    rate: m.seconds > 0 ? tonnes / (m.seconds / 3600) : undefined,
    goods,
    worth: priced.length ? priced.reduce((a, x) => a + x.worth!, 0) : undefined
  }
}
