import { describe, expect, it } from 'vitest'
import { applyCargoFile, applyEvent, createState, type JEvent } from '../src/main/journal/reducer'
import { buildOptions, commanderBrief, importQuest, latchQuests, missingInput, ownedShipOptions, questPrompt, QUEST_TEMPLATES, sanitizeQuests, stepDone, templateValues, trackName, trackProgress } from '../src/shared/quests'

const ev = (event: string, rest: Record<string, unknown> = {}): JEvent => ({ timestamp: '2026-12-01T10:00:00Z', event, ...rest })

function commander() {
  const s = createState()
  applyEvent(s, ev('LoadGame', { Commander: 'Secret Name', FID: 'F123', Credits: 40_000_000, Ship: 'krait_mkii', ShipID: 3, Odyssey: true }))
  applyEvent(s, ev('Rank', { Combat: 4, Trade: 2, Explore: 3, Soldier: 0, Exobiologist: 0, Federation: 3, Empire: 0, CQC: 0 }))
  applyEvent(s, ev('Progress', { Combat: 45, Trade: 10, Explore: 0, Soldier: 0, Exobiologist: 0, Federation: 5, Empire: 0, CQC: 0 }))
  applyEvent(s, ev('Loadout', {
    ShipID: 3, Ship: 'krait_mkii', Rebuy: 2_000_000, MaxJumpRange: 22.5, CargoCapacity: 16,
    Modules: [{ Slot: 'FrameShiftDrive', Item: 'int_hyperdrive_size5_class5', On: true, Engineering: { BlueprintName: 'FSD_LongRange', Level: 3, Quality: 1, Engineer: 'Felicity Farseer', Modifiers: [] } }]
  }))
  applyEvent(s, ev('EngineerProgress', { Engineers: [{ Engineer: 'Felicity Farseer', EngineerID: 300100, Progress: 'Unlocked', Rank: 3, RankProgress: 40 }, { Engineer: 'Elvira Martuuk', Progress: 'Invited' }] }))
  applyEvent(s, ev('Materials', { Raw: [{ Name: 'iron', Count: 120 }], Manufactured: [{ Name: 'pharmaceuticalisolators', Name_Localised: 'Pharmaceutical Isolators', Count: 12 }], Encoded: [] }))
  return s
}

const reply = (json: string) => `Here's a plan for you, Commander.\n\nFirst, a few thoughts...\n\n\`\`\`json\n${json}\n\`\`\`\n\nGood luck!`

describe('personal quests', () => {
  it('writes a prompt with the commander context and the reply format, but no name or ID', () => {
    const s = commander()
    const brief = commanderBrief(s)
    expect(brief).toContain('Credits: 40,000,000')
    expect(brief).toContain('Combat Expert (45%)')
    expect(brief).toContain('- FSD: 5A Frame Shift Drive [Increased Range G3]')
    expect(brief).toContain('Felicity Farseer G3 (40% to next)')
    expect(brief).toContain('Elvira Martuuk (Invited)')
    expect(brief).toContain('Pharmaceutical Isolators 12/100')
    const p = questPrompt(QUEST_TEMPLATES.find((t) => t.id === 'engineer-ship')!, { role: 'bounty hunting' }, s)
    expect(p).toContain('Plan the engineering upgrades for my Krait MkII for bounty hunting')
    expect(p).toContain('"edcQuest": 1')
    expect(p).toContain('Combat: 0=Harmless')
    expect(p).toContain("Don't ask me questions first")
    expect(p).toContain('Name a system or station only when you are sure it is right')
    expect(p).toContain('"material":"<exact in-game English name>"')
    expect(p).toContain('at most 12')
    expect(p).not.toContain('Secret Name')
    expect(p).not.toContain('F123')
  })

  it('outfits any owned ship for a chosen role, with its stored fit', () => {
    const s = commander()
    applyEvent(s, ev('Docked', { StarSystem: 'Diaguandri', StationName: 'Ray Gateway', MarketID: 1 }))
    applyEvent(s, ev('Loadout', { ShipID: 9, Ship: 'federation_dropship_mkii', ShipName: 'Brick', ShipIdent: 'GN-03F', Modules: [{ Slot: 'MediumHardpoint1', Item: 'hpt_pulselaser_gimbal_medium', On: true }] }))
    applyEvent(s, ev('ShipyardSwap', { ShipID: 3, ShipType: 'krait_mkii', StoreShipID: 9, StoreOldShip: 'federation_dropship_mkii' }))
    const t = QUEST_TEMPLATES.find((x) => x.id === 'outfit-ship')!
    // The ship you're flying comes first, and is the default.
    expect(ownedShipOptions(s).map(([id]) => id)).toEqual(['3', '9'])
    expect(ownedShipOptions(s)[0][1]).toBe('Krait MkII (flying now)')
    expect(ownedShipOptions(s)[1][1]).toMatch(/^Federal Assault Ship “Brick” GN-03F \(at Ray Gateway\)$/)
    expect(templateValues(t, {}, s)).toEqual({ ship: '3', role: 'combat', notes: '' })
    // A stale or forged ship id falls back to the default instead of reaching the prompt.
    expect(templateValues(t, { ship: '999', role: 'nope' }, s)).toMatchObject({ ship: '3', role: 'combat' })

    const p = questPrompt(t, { ship: '9', role: 'exploration', notes: 'budget 50 million' }, s)
    expect(p).toContain("Outfit my Federal Assault Ship for Exploration. It's stored at Ray Gateway. Its current fit:")
    expect(p).toContain('- Medium 1 hardpoint: Pulse Laser (gimballed, medium)')
    expect(p).toContain('Also: budget 50 million.')
    expect(questPrompt(t, { ship: '3', role: 'mining' }, s)).toContain('Outfit my Krait MkII for Laser mining. It is the ship I am flying now')
    expect(missingInput(t, templateValues(t, {}, s))).toBeUndefined()
    expect(missingInput(t, templateValues(t, {}, createState()))?.id).toBe('ship') // no ships known yet
  })

  it('plans the supply of a colonisation build from what it still needs', () => {
    const s = commander()
    applyEvent(s, ev('Loadout', { ShipID: 7, Ship: 'type9', CargoCapacity: 720, Modules: [] }))
    applyEvent(s, ev('Docked', { StarSystem: 'HIP 20485', StationName: 'Kuo Base', MarketID: 1 }))
    // Shape from jixxed/ed-journal-schemas; not checked against real journals.
    applyEvent(s, ev('ColonisationConstructionDepot', {
      MarketID: 1, ConstructionProgress: 0.4, ConstructionComplete: false, ConstructionFailed: false,
      ResourcesRequired: [
        { Name: '$steel_name;', Name_Localised: 'Steel', RequiredAmount: 2000, ProvidedAmount: 500, Payment: 5000 },
        { Name: '$cmmcomposite_name;', Name_Localised: 'CMM Composite', RequiredAmount: 100, ProvidedAmount: 100, Payment: 6800 }
      ]
    }))
    applyCargoFile(s, { timestamp: 'x', event: 'Cargo', Vessel: 'Ship', Count: 300, Inventory: [{ Name: 'steel', Count: 300 }] })
    const t = QUEST_TEMPLATES.find((x) => x.id === 'supply-build')!
    expect(buildOptions(s)).toEqual([['1', 'Kuo Base (HIP 20485)']])
    expect(templateValues(t, {}, s)).toEqual({ build: '1', notes: '' })
    const p = questPrompt(t, { build: '1', notes: 'large pads only' }, s)
    expect(p).toContain('Plan how to supply my colonisation build "Kuo Base" in HIP 20485. It is 40% done and still needs, in tonnes:\n- Steel: 1,500 t (300 t already in my hold)\n')
    expect(p).not.toContain('CMM Composite: ')
    expect(p).toContain('My ship carries 720 t a load, so that is about 3 trips. Also: large pads only.')
    // No build yet: the field is missing, so the form asks for it.
    expect(missingInput(t, templateValues(t, {}, createState()))?.id).toBe('build')
  })

  it('imports a reply, resolving needs by the names an LLM writes', () => {
    const s = commander()
    const r = importQuest(reply(`{
      "edcQuest": 1, "title": "Krait bounty build", "summary": "Engineer FSD and weapons.",
      "steps": [
        { "title": "Collect Pharmaceutical Isolators", "where": "HGE in Boom systems", "needs": [{ "kind": "material", "material": "Pharmaceutical Isolators", "count": 30 }] },
        { "title": "Farseer to grade 5", "needs": [{ "kind": "engineer", "engineer": "felicity farseer", "grade": 5 }] },
        { "title": "Reach Dangerous", "needs": [{ "kind": "rank", "rank": "Combat", "level": "Dangerous" }] },
        { "title": "Save up", "needs": [{ "kind": "credits", "amount": "50,000,000" }] },
        { "title": "Buy a Python Mk II", "track": { "kind": "ship", "ship": "Krait Mk II" } },
        { "title": "Fit a 5A FSD", "detail": "At Jameson Memorial." },
        { "title": "Grab iron and Unobtainium", "needs": [{ "kind": "material", "material": "Iron", "count": 50 }, { "kind": "material", "material": "Unobtainium", "count": 5 }] },
      ]
    }`), 'engineer-ship', '2026-12-04T10:00:00Z', 'q1')
    expect(r.error).toBeUndefined()
    const q = r.quest!
    expect(q.title).toBe('Krait bounty build')
    expect(q.steps).toHaveLength(7)
    expect(q.steps[0].needs).toEqual([{ kind: 'material', material: 'pharmaceuticalisolators', count: 30 }])
    expect(q.steps[2].needs).toEqual([{ kind: 'rank', rank: 'Combat', level: 6 }])
    expect(q.steps[3].needs).toEqual([{ kind: 'credits', amount: 50_000_000 }])
    expect(q.steps[4].needs).toEqual([{ kind: 'ship', ship: 'krait_mkii' }]) // the older single "track" still reads
    expect(q.steps[5].needs).toBeUndefined()
    // Iron alone would tick the step before the Unobtainium is in, so the whole step goes by hand.
    expect(q.steps[6].needs).toBeUndefined()
    expect(r.warnings).toEqual(['Step 7: unknown material "Unobtainium", so it\'s ticked by hand.'])

    // Progress comes straight from the journal state.
    expect(trackProgress(q.steps[0].needs![0], s)).toMatchObject({ have: 12, need: 30, label: '12 / 30', done: false })
    expect(trackProgress(q.steps[1].needs![0], s)).toMatchObject({ label: 'G3 of G5', done: false })
    expect(trackProgress(q.steps[2].needs![0], s)).toMatchObject({ label: 'Expert, need Dangerous', done: false })
    expect(stepDone(q.steps[4], s)).toBe(true) // already owns a Krait MkII
    applyEvent(s, ev('MaterialCollected', { Category: 'Manufactured', Name: 'pharmaceuticalisolators', Count: 18 }))
    expect(stepDone(q.steps[0], s)).toBe(true)
    expect(stepDone({ ...q.steps[5], done: true }, s)).toBe(true)
  })

  it('ticks a step with several needs only when all are met, with material counts capped by grade', () => {
    const s = commander()
    const r = importQuest(reply(`{ "title": "FSD G5", "steps": [{ "title": "Gather FSD materials", "needs": [
      { "kind": "material", "material": "Iron", "count": 100 },
      { "kind": "material", "material": "Pharmaceutical Isolators", "count": 150 }
    ] }] }`), 'engineer-ship', 'now', 'q')
    const st = r.quest!.steps[0]
    // Pharmaceutical Isolators are grade 5, capped at 100, so 150 could never be met.
    expect(st.needs).toEqual([{ kind: 'material', material: 'iron', count: 100 }, { kind: 'material', material: 'pharmaceuticalisolators', count: 100 }])
    expect(st.needs!.map(trackName)).toEqual(['Iron', 'Pharmaceutical Isolators'])
    expect(trackName({ kind: 'rank', rank: 'Explore', level: 3 })).toBe('Exploration rank')
    expect(trackName({ kind: 'ship', ship: 'krait_mkii' })).toBe('Krait MkII')
    expect(stepDone(st, s)).toBe(false) // iron 120 of 100 is met, isolators 12 of 100 is not
    applyEvent(s, ev('MaterialCollected', { Category: 'Manufactured', Name: 'pharmaceuticalisolators', Count: 88 }))
    expect(stepDone(st, s)).toBe(true)

    // Needs past the limit would be cut off and tick the step early, so it goes by hand.
    const many = JSON.stringify({ title: 'T', steps: [{ title: 'S', needs: Array.from({ length: 13 }, () => ({ kind: 'credits', amount: 1 })) }] })
    const big = importQuest(many, 'custom', 'now', 'q')
    expect(big.quest!.steps[0].needs).toBeUndefined()
    expect(big.warnings).toEqual(["Step 1: more than 12 needs, so it's ticked by hand."])
  })

  it('keeps a step done once its needs were met, even after the materials are spent', () => {
    const s = commander()
    const r = importQuest(reply(`{ "title": "Trade", "steps": [
      { "title": "Hold isolators", "needs": [{ "kind": "material", "material": "Pharmaceutical Isolators", "count": 30 }] },
      { "title": "Roll at Farseer" }
    ] }`), 'engineer-ship', 'now', 'q')
    let list = [r.quest!]
    expect(latchQuests(list, s)).toBeUndefined() // 12 of 30: nothing to mark
    applyEvent(s, ev('MaterialCollected', { Category: 'Manufactured', Name: 'pharmaceuticalisolators', Count: 18 }))
    list = latchQuests(list, s)!
    expect(list[0].steps.map((st) => st.done)).toEqual([true, undefined])
    expect(latchQuests(list, s)).toBeUndefined() // already marked
    applyEvent(s, ev('MaterialDiscarded', { Category: 'Manufactured', Name: 'pharmaceuticalisolators', Count: 20 }))
    expect(stepDone(list[0].steps[0], s)).toBe(true)
  })

  it('explains a reply with no usable JSON', () => {
    expect(importQuest('Sure! Go mine some painite.', 'custom', 'now', 'q').error).toMatch(/Couldn't find the JSON block/)
    expect(importQuest('```json\n{"edcQuest":1,"title":"x","steps":[{"detail":"no title"}]}\n```', 'custom', 'now', 'q').error).toMatch(/no steps/)
  })

  it('treats imported text as plain, capped strings and re-checks saved quests', () => {
    const long = 'x'.repeat(5000)
    const r = importQuest(`{"title":"<b>Hi</b>\\u0007","steps":[{"title":"${long}"}]}`, 'custom', 'now', 'q')
    expect(r.quest!.title).toBe('<b>Hi</b>') // rendered as text by React, never as HTML
    expect(r.quest!.steps[0].title.length).toBe(160)
    const saved = sanitizeQuests([
      r.quest, { id: 'bad' }, null,
      { id: 'q2', title: 'T', steps: [{ id: 's', title: 'S', done: 'yes', track: { kind: 'credits', amount: -5 } }] },
      { id: 'q3', title: 'Saved before needs', steps: [{ id: 's', title: 'S', track: { kind: 'credits', amount: 5 } }] }
    ])
    expect(saved.map((q) => q.id)).toEqual(['q', 'q2', 'q3'])
    expect(saved[1].steps[0]).toEqual({ id: 's', title: 'S', detail: undefined, where: undefined, needs: undefined, done: undefined })
    expect(saved[2].steps[0].needs).toEqual([{ kind: 'credits', amount: 5 }])
  })
})
