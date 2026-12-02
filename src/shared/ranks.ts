const ELITE = ['Elite', 'Elite I', 'Elite II', 'Elite III', 'Elite IV', 'Elite V']

export const RANK_NAMES: Record<string, string[]> = {
  Combat: ['Harmless', 'Mostly Harmless', 'Novice', 'Competent', 'Expert', 'Master', 'Dangerous', 'Deadly', ...ELITE],
  Trade: ['Penniless', 'Mostly Penniless', 'Peddler', 'Dealer', 'Merchant', 'Broker', 'Entrepreneur', 'Tycoon', ...ELITE],
  Explore: ['Aimless', 'Mostly Aimless', 'Scout', 'Surveyor', 'Trailblazer', 'Pathfinder', 'Ranger', 'Pioneer', ...ELITE],
  Soldier: ['Defenceless', 'Mostly Defenceless', 'Rookie', 'Soldier', 'Gunslinger', 'Warrior', 'Gladiator', 'Deadeye', ...ELITE],
  Exobiologist: ['Directionless', 'Mostly Directionless', 'Compiler', 'Collector', 'Cataloguer', 'Taxonomist', 'Ecologist', 'Geneticist', ...ELITE],
  CQC: ['Helpless', 'Mostly Helpless', 'Amateur', 'Semi Professional', 'Professional', 'Champion', 'Hero', 'Legend', ...ELITE],
  Federation: ['None', 'Recruit', 'Cadet', 'Midshipman', 'Petty Officer', 'Chief Petty Officer', 'Warrant Officer', 'Ensign', 'Lieutenant', 'Lieutenant Commander', 'Post Commander', 'Post Captain', 'Rear Admiral', 'Vice Admiral', 'Admiral'],
  Empire: ['None', 'Outsider', 'Serf', 'Master', 'Squire', 'Knight', 'Lord', 'Baron', 'Viscount', 'Count', 'Earl', 'Marquis', 'Duke', 'Prince', 'King']
}

export const RANK_LABELS: Record<string, string> = {
  Combat: 'Combat',
  Trade: 'Trade',
  Explore: 'Exploration',
  Soldier: 'Mercenary',
  Exobiologist: 'Exobiology',
  CQC: 'CQC',
  Federation: 'Federal Navy',
  Empire: 'Imperial Navy'
}

export const RANK_ORDER = ['Combat', 'Trade', 'Explore', 'Soldier', 'Exobiologist', 'Federation', 'Empire', 'CQC']

export function rankName(track: string, rank: number): string {
  return RANK_NAMES[track]?.[rank] ?? `Rank ${rank}`
}

/** Base ranks before Elite, used to size progress bars. Navy tracks have 15 steps. */
export function rankSteps(track: string): number {
  return track === 'Federation' || track === 'Empire' ? 15 : 9
}

export function repLabel(v: number): string {
  if (v >= 90) return 'Allied'
  if (v >= 35) return 'Friendly'
  if (v >= 4) return 'Cordial'
  if (v > -35) return 'Neutral'
  if (v > -90) return 'Unfriendly'
  return 'Hostile'
}
