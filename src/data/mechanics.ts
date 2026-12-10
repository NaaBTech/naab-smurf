/**
 * Curated mechanical interaction layer.
 *
 * Kept separate from the statistical dataset on purpose:
 *  - a statistical edge describes observed outcomes;
 *  - a mechanical edge describes an ability interaction that can be explained.
 *
 * Ability names are checked against the 7.42a hero kits (including Bex,
 * added 2026-12-09) that ship in heroes.json. These are editorial notes, not
 * mined probabilities. Unknown or patch-sensitive interactions are intentionally
 * omitted rather than guessed.
 */

export const MECHANICS_META = {
  patch: '7.42a',
  reviewedAt: '2026-12-10',
  patchNotesUrl: 'https://www.dota2.com/patches/7.42a',
  scope:
    'Qualitative ability interactions only. Numeric values, talents and item interactions are not modelled.',
} as const;
export interface MechanicalCounter {
  from: string;
  to: string;
  ability: string;
  label: string;
  detail: string;
  strength: 1 | 2 | 3;
}

export interface CuratedSynergy {
  a: string;
  b: string;
  ability: string;
  label: string;
  detail: string;
  execution: string;
  risk: string;
  strength: 1 | 2 | 3;
}

export interface CuratedCombo {
  heroes: string[];
  name: string;
  abilities: string[];
  detail: string;
  execution: string;
  risk: string;
}

export interface Friction {
  a: string;
  b: string;
  label: string;
  detail: string;
  compensation: string;
}

export const MECHANICAL_COUNTERS: MechanicalCounter[] = [
  { from: 'silencer', to: 'storm_spirit', ability: 'Global Silence', label: 'Silence closes the Ball Lightning window', detail: 'Global Silence is cast from anywhere and stops Storm Spirit from casting Ball Lightning or his damage combo.', strength: 3 },
  { from: 'silencer', to: 'ember_spirit', ability: 'Global Silence', label: 'Silence strands the remnant game', detail: 'Ember Spirit cannot jump to a Fire Remnant or refresh Flame Guard while globally silenced.', strength: 3 },
  { from: 'silencer', to: 'puck', ability: 'Global Silence', label: 'Silence removes Puck’s escape layer', detail: 'Puck cannot Phase Shift, Illusory Orb or Waning Rift out of a fight while silenced.', strength: 2 },
  { from: 'silencer', to: 'tinker', ability: 'Global Silence', label: 'Silence stops Rearm', detail: 'Tinker’s entire pattern depends on Rearm and spellcasting; a global silence removes that pattern wherever he is.', strength: 2 },
  { from: 'silencer', to: 'invoker', ability: 'Global Silence', label: 'Silence interrupts the invoke chain', detail: 'Invoker cannot Invoke or cast while silenced, which removes his layered spell sequence for the duration.', strength: 2 },
  { from: 'night_stalker', to: 'storm_spirit', ability: 'Crippling Fear', label: 'Night silence catches the storm', detail: 'Crippling Fear silences in an area at night, preventing Ball Lightning escapes if Storm Spirit is caught inside it.', strength: 2 },
  { from: 'night_stalker', to: 'puck', ability: 'Crippling Fear', label: 'Area silence vs. slippery caster', detail: 'Crippling Fear covers Puck’s escape route at night; Puck cannot Phase Shift or Orb while silenced.', strength: 2 },
  { from: 'bloodseeker', to: 'storm_spirit', ability: 'Rupture', label: 'Movement becomes damage', detail: 'Rupture punishes Ball Lightning’s travel distance, turning Storm Spirit’s main escape into health loss.', strength: 3 },
  { from: 'bloodseeker', to: 'slark', ability: 'Rupture', label: 'Rupture follows Shadow Dance', detail: 'Slark’s escape pattern relies on movement and Shadow Dance; Rupture makes every step of that escape cost health.', strength: 2 },
  { from: 'disruptor', to: 'storm_spirit', ability: 'Static Storm', label: 'Static Storm shuts the storm down', detail: 'Static Storm silences in an area and Kinetic Field limits Ball Lightning’s exit paths; Glimpse can also rewind a committed jump.', strength: 3 },
  { from: 'disruptor', to: 'queenofpain', ability: 'Glimpse', label: 'Glimpse undoes the Blink', detail: 'Glimpse returns Queen of Pain to her previous position after a Blink, removing the safety of her mobility spell.', strength: 2 },
  { from: 'disruptor', to: 'antimage', ability: 'Glimpse', label: 'Glimpse punishes the Blink timing', detail: 'Anti-Mage’s Blink creates distance, but Glimpse can pull him back into the fight and Kinetic Field can contain the follow-up.', strength: 2 },
  { from: 'lion', to: 'storm_spirit', ability: 'Hex', label: 'Instant Hex beats the jump', detail: 'Hex is an instant targeted disable that removes Storm Spirit’s ability to Ball Lightning away before follow-up lockdown lands.', strength: 3 },
  { from: 'shadow_shaman', to: 'storm_spirit', ability: 'Hex', label: 'Two layers of instant lockdown', detail: 'Hex and Shackles give Shadow Shaman two separate ways to hold a mobile core in place.', strength: 2 },
  { from: 'doom_bringer', to: 'bristleback', ability: 'Doom', label: 'Doom applies Break to the tank', detail: 'Doom silences Bristleback and applies Break, removing the passive damage reduction that makes him durable.', strength: 3 },
  { from: 'doom_bringer', to: 'huskar', ability: 'Doom', label: 'Break turns off Berserker’s Blood', detail: 'Doom’s Break removes Berserker’s Blood, stripping Huskar of the resistance and regeneration that power his low-health plan.', strength: 3 },
  { from: 'doom_bringer', to: 'phantom_assassin', ability: 'Doom', label: 'Break removes Blur', detail: 'Doom applies Break, turning off Blur’s evasion and making Phantom Assassin materially easier to hit.', strength: 2 },
  { from: 'doom_bringer', to: 'tinker', ability: 'Doom', label: 'Doom removes Rearm from the fight', detail: 'A doomed Tinker cannot cast Rearm or his spell sequence, which is the core of his combat pattern.', strength: 2 },
  { from: 'viper', to: 'bristleback', ability: 'Nethertoxin', label: 'Nethertoxin breaks the passive', detail: 'Nethertoxin applies Break, disabling Bristleback while Viper’s poison damage continues to tick.', strength: 3 },
  { from: 'viper', to: 'huskar', ability: 'Nethertoxin', label: 'Break punishes the low-health plan', detail: 'Nethertoxin’s Break removes Berserker’s Blood, so Huskar cannot rely on his signature low-health resistance.', strength: 3 },
  { from: 'viper', to: 'phantom_assassin', ability: 'Nethertoxin', label: 'Break removes Blur', detail: 'Nethertoxin applies Break, removing Blur’s evasion while Viper’s sustained damage keeps pressure on.', strength: 2 },
  { from: 'shredder', to: 'phantom_assassin', ability: 'Reactive Armor', label: 'Evasion misses still build armor', detail: 'Blur’s evasion makes attacks miss Timbersaw, but since 7.42a a missed attack still grants a Reactive Armor stack, so evasion does not deny his durability.', strength: 2 },
  { from: 'ancient_apparition', to: 'huskar', ability: 'Ice Blast', label: 'Anti-heal vs. the low-health bruiser', detail: 'Ice Blast prevents healing and applies a shatter threshold, directly opposing the regeneration Huskar relies on.', strength: 3 },
  { from: 'ancient_apparition', to: 'alchemist', ability: 'Ice Blast', label: 'Ice Blast cuts Chemical Rage sustain', detail: 'Chemical Rage’s regeneration is neutralized by Ice Blast, reducing Alchemist’s ability to frontline through damage.', strength: 3 },
  { from: 'ancient_apparition', to: 'life_stealer', ability: 'Ice Blast', label: 'Anti-heal vs. Feast', detail: 'Ice Blast prevents the healing that Lifestealer generates through Feast and sustain items.', strength: 2 },
  { from: 'ancient_apparition', to: 'necrolyte', ability: 'Ice Blast', label: 'Anti-sustain vs. Death Pulse', detail: 'Ice Blast suppresses Death Pulse healing and makes Necrophos’s attrition plan much harder to execute.', strength: 2 },
  { from: 'ancient_apparition', to: 'oracle', ability: 'Ice Blast', label: 'Healing denial pressures Oracle’s saves', detail: 'Ice Blast blocks the healing portion of Oracle’s kit; False Promise can still delay damage, but the recovery window is compromised.', strength: 2 },
  { from: 'axe', to: 'phantom_lancer', ability: 'Berserker’s Call', label: 'Taunt into Counter Helix', detail: 'Berserker’s Call forces illusions and Phantom Lancers to attack Axe, triggering Counter Helix against the clustered army.', strength: 3 },
  { from: 'axe', to: 'meepo', ability: 'Berserker’s Call', label: 'Call punishes the clone stack', detail: 'Meepo’s clones clump around fights; Call and Counter Helix turn that clustering into area physical damage.', strength: 2 },
  { from: 'earthshaker', to: 'phantom_lancer', ability: 'Echo Slam', label: 'Echo Slam multiplies off illusions', detail: 'Echo Slam’s echo damage counts nearby units, so Phantom Lancer’s illusions amplify the ultimate’s damage.', strength: 3 },
  { from: 'earthshaker', to: 'meepo', ability: 'Echo Slam', label: 'Every Meepo is another echo', detail: 'Divided We Stand puts multiple Meepo bodies in the fight, all of which feed Echo Slam’s echo count.', strength: 3 },
  { from: 'earthshaker', to: 'broodmother', ability: 'Echo Slam', label: 'Echo Slam clears the spider wave', detail: 'Spiderlings and Broodmother’s summons add echo targets while Fissure blocks the lane escape route.', strength: 2 },
  { from: 'sven', to: 'phantom_lancer', ability: 'Great Cleave', label: 'Cleave answers the illusion army', detail: 'Great Cleave hits the real Phantom Lancer through his illusions and clears the wave at the same time.', strength: 3 },
  { from: 'sven', to: 'meepo', ability: 'Great Cleave', label: 'Cleave punishes stacked clones', detail: 'Meepo’s clones stand close enough for Cleave to hit several bodies with each attack.', strength: 2 },
  { from: 'tidehunter', to: 'meepo', ability: 'Ravage', label: 'One Ravage, every Meepo', detail: 'Ravage’s area stun catches the clone stack, and Kraken Shell makes Tidehunter resistant to the retaliation.', strength: 2 },
  { from: 'winter_wyvern', to: 'sven', ability: "Winter's Curse", label: 'Curse turns the cleave inward', detail: 'Winter’s Curse forces Sven to attack his own allies, turning his high physical damage into a liability.', strength: 3 },
  { from: 'winter_wyvern', to: 'ursa', ability: "Winter's Curse", label: 'Curse defuses the melee carry', detail: 'Ursa’s damage is concentrated in close-range attacks; Winter’s Curse makes those attacks land on his own team.', strength: 3 },
  { from: 'winter_wyvern', to: 'troll_warlord', ability: "Winter's Curse", label: 'Curse stops the single-target shred', detail: 'Troll Warlord wants a prolonged single-target fight; Winter’s Curse redirects that pressure and buys time for repositioning.', strength: 2 },
  { from: 'dazzle', to: 'legion_commander', ability: 'Shallow Grave', label: 'Grave denies the Duel kill', detail: 'Shallow Grave prevents the Duel target from dying, which can waste Legion Commander’s commit window.', strength: 3 },
  { from: 'oracle', to: 'legion_commander', ability: 'False Promise', label: 'False Promise delays the Duel damage', detail: 'False Promise turns Duel damage into delayed damage and gives Oracle time to heal through it.', strength: 2 },
  { from: 'oracle', to: 'doom_bringer', ability: 'False Promise', label: 'False Promise buys time through Doom', detail: 'False Promise delays Doom’s damage, giving the doomed ally a window to disengage after the silence expires.', strength: 2 },
  { from: 'omniknight', to: 'phantom_assassin', ability: 'Guardian Angel', label: 'Guardian Angel blanks physical burst', detail: 'Guardian Angel grants physical damage immunity in an area, directly denying Phantom Assassin’s crit-based kill window.', strength: 3 },
  { from: 'omniknight', to: 'sven', ability: 'Guardian Angel', label: 'Physical immunity vs. cleave', detail: 'Guardian Angel removes Sven’s physical damage window and protects the whole team from Cleave follow-up.', strength: 3 },
  { from: 'pugna', to: 'zuus', ability: 'Nether Ward', label: 'Nether Ward punishes spell spam', detail: 'Nether Ward zaps heroes for casting, which is especially punishing against Zeus’s low-cooldown spell pattern.', strength: 3 },
  { from: 'pugna', to: 'storm_spirit', ability: 'Nether Ward', label: 'Every Ball Lightning cast has a cost', detail: 'Storm Spirit’s mobility and damage pattern involves repeated casts; Nether Ward turns that frequency into magic damage against him.', strength: 2 },
  { from: 'pugna', to: 'tinker', ability: 'Nether Ward', label: 'Nether Ward taxes Rearm', detail: 'Tinker casts more often than almost any core; Nether Ward makes each part of his spell loop dangerous.', strength: 2 },
  { from: 'antimage', to: 'medusa', ability: 'Mana Break', label: 'Mana Break drains Mana Shield', detail: 'Mana Break attacks Medusa’s health through the resource that fuels Mana Shield, exactly the defense she wants to rely on.', strength: 3 },
  { from: 'antimage', to: 'storm_spirit', ability: 'Mana Break', label: 'Mana denial vs. Ball Lightning', detail: 'Anti-Mage’s mana burn reduces Storm Spirit’s ability to keep casting Ball Lightning and his damage spells.', strength: 2 },
  { from: 'antimage', to: 'tinker', ability: 'Mana Break', label: 'Mana denial vs. the spell loop', detail: 'Anti-Mage can burn Tinker’s mana and use Counterspell to blunt the first spell, disrupting the Rearm loop.', strength: 2 },
  { from: 'rattletrap', to: 'storm_spirit', ability: 'Power Cogs', label: 'Cogs contain the storm', detail: 'Power Cogs creates a physical arena that limits Ball Lightning’s exits; Battery Assault keeps pressure on inside it.', strength: 3 },
  { from: 'rattletrap', to: 'ember_spirit', ability: 'Power Cogs', label: 'Cogs limit remnant escapes', detail: 'Power Cogs restricts Ember Spirit’s movement options and forces him to fight through Battery Assault.', strength: 2 },
  { from: 'spirit_breaker', to: 'storm_spirit', ability: 'Nether Strike', label: 'Global charge into lockdown', detail: 'Charge of Darkness finds Storm Spirit across the map and Nether Strike adds a reliable stun on arrival.', strength: 2 },
  { from: 'spirit_breaker', to: 'tinker', ability: 'Charge of Darkness', label: 'Charge finds the Rearm caster', detail: 'Charge of Darkness gives Spirit Breaker global access to Tinker’s position, interrupting the spell loop with a stun.', strength: 2 },
  { from: 'slardar', to: 'riki', ability: 'Corrosive Haze', label: 'Haze reveals the invisible assassin', detail: 'Corrosive Haze grants vision of Riki and reduces his armor, removing the safety of Cloak and Dagger.', strength: 3 },
  { from: 'slardar', to: 'bounty_hunter', ability: 'Corrosive Haze', label: 'Reveal vs. Shadow Walk', detail: 'Corrosive Haze’s vision exposes Bounty Hunter’s position and sets up Slithereen Crush follow-up.', strength: 2 },
  { from: 'slardar', to: 'weaver', ability: 'Corrosive Haze', label: 'Reveal vs. Shukuchi', detail: 'Corrosive Haze keeps Weaver visible through Shukuchi’s invisibility window and amplifies physical follow-up.', strength: 2 },
  { from: 'nyx_assassin', to: 'tinker', ability: 'Impale', label: 'Burst the fragile spell core', detail: 'Nyx’s invisibility and Impale give him a reliable route onto Tinker, while Spiked Carapace punishes the first retaliatory spell.', strength: 3 },
  { from: 'nyx_assassin', to: 'zuus', ability: 'Mind Flare', label: 'Intelligence-scaling burst', detail: 'Mind Flare deals damage based on the target’s intelligence, making high-INT casters like Zeus vulnerable to Nyx’s pickoff pattern.', strength: 2 },
  { from: 'pudge', to: 'storm_spirit', ability: 'Meat Hook', label: 'Hook pulls the storm out of position', detail: 'Meat Hook can drag Storm Spirit away from his planned escape path, and Dismember adds a channeled lockdown.', strength: 2 },
  { from: 'legion_commander', to: 'slark', ability: 'Duel', label: 'Duel locks the slippery carry', detail: 'Duel is a targeted lockdown that prevents Slark from using Pounce or Shadow Dance to reset the fight.', strength: 2 },
  { from: 'legion_commander', to: 'weaver', ability: 'Duel', label: 'Duel stops the Time Lapse escape', detail: 'A dueled Weaver cannot use Shukuchi or Time Lapse to leave the committed fight until the Duel resolves.', strength: 2 },
  { from: 'ringmaster', to: 'legion_commander', ability: 'Escape Act', label: 'Box the Duel target', detail: 'Escape Act can remove an ally from the fight’s targeting layer, disrupting the follow-up damage window on a Duel target; it is a timing-dependent answer, not an immunity.', strength: 1 },
  { from: 'pugna', to: 'necrolyte', ability: 'Life Drain', label: 'Sustain vs. attrition', detail: 'Life Drain gives Pugna a way to outlast Necrophos’s attrition pattern while Decrepify can protect an ally from physical follow-up.', strength: 1 },
  { from: 'grimstroke', to: 'meepo', ability: 'Soulbind', label: 'Soulbind spreads single-target control', detail: 'Soulbind duplicates single-target spells onto the linked hero, which is valuable against a clone hero that wants to spread pressure.', strength: 1 },
  { from: 'winter_wyvern', to: 'phantom_lancer', ability: 'Splinter Blast', label: 'AoE pressure vs. illusions', detail: 'Splinter Blast gives Winter Wyvern area damage and a slow that helps identify and pressure the real Phantom Lancer.', strength: 1 },
];

export const CURATED_SYNERGIES: CuratedSynergy[] = [
  { a: 'magnataur', b: 'sven', ability: 'Reverse Polarity + God\'s Strength', label: 'The classic cleave wombo', detail: 'Reverse Polarity stacks enemies into Sven’s Cleave while God’s Strength supplies the damage to delete the group.', execution: 'Magnus must land RP on the priority targets before Sven commits; Sven needs his ultimate and a safe approach.', risk: 'Both heroes want to commit at the same moment; a missed RP or a forced Sven ultimate can leave the team without a fight.', strength: 3 },
  { a: 'magnataur', b: 'ember_spirit', ability: 'Reverse Polarity + Sleight of Fist', label: 'Clustered targets feed Ember', detail: 'RP holds targets together, letting Ember Spirit layer Sleight of Fist and his spell damage on a static group.', execution: 'Ember should hold Sleight until RP lands; Magnus needs a Blink or a flank to start.', risk: 'Ember is fragile if the RP misses; both heroes need a follow-up disable to finish the window.', strength: 2 },
  { a: 'enigma', b: 'disruptor', ability: 'Black Hole + Static Storm', label: 'Two overlapping fight-winners', detail: 'Black Hole holds targets inside Static Storm, combining a hard disable with a silence field that prevents escape spells.', execution: 'Disruptor places Static Storm on the Black Hole target; both ultimates should not be wasted on the same lone hero.', risk: 'Enormous cooldown investment; if the enemy has a save or a counter-initiation, the pair can lose the next fight.', strength: 3 },
  { a: 'faceless_void', b: 'invoker', ability: 'Chronosphere + Sun Strike', label: 'Time-locked AoE', detail: 'Chronosphere freezes a group in place while Invoker layers his area damage into the sphere.', execution: 'Invoker must queue the combo before Chrono lands; Void should avoid catching allied damage dealers inside.', risk: 'Chronosphere can freeze allies too, so the timing and target selection matter more than raw damage.', strength: 3 },
  { a: 'faceless_void', b: 'kunkka', ability: 'Chronosphere + Ghostship', label: 'A static fight for Kunkka', detail: 'Chrono holds targets inside Torrent and Ghostship follow-up, turning a mobile fight into a stationary damage check.', execution: 'Kunkka should place Torrent and Ghostship on the Chrono area, not chase scattered targets.', risk: 'Both heroes have long cooldowns; the combo is strongest when the enemy must fight, not when they can disengage.', strength: 2 },
  { a: 'dark_seer', b: 'sven', ability: 'Vacuum + Wall of Replica + Great Cleave', label: 'Vacuum into a cleave pocket', detail: 'Vacuum pulls enemies into a tight pocket, Wall creates stat-boosted clones, and Sven’s Cleave hits the whole group.', execution: 'Dark Seer initiates with Vacuum and Wall, then Sven commits with God’s Strength.', risk: 'Requires a coordinated engage; if the enemy spreads before the Wall, the combo loses most of its value.', strength: 3 },
  { a: 'tidehunter', b: 'kunkka', ability: 'Ravage + Ghostship', label: 'Layered teamfight lockdown', detail: 'Ravage provides the initial AoE stun while Ghostship and Torrent keep the fight static for follow-up damage.', execution: 'Tide should Ravage first; Kunkka can pre-place Torrent or Ghostship on the expected commit.', risk: 'Two long-cooldown ultimates; a BKB carry or a split push can force them out of the ideal fight.', strength: 2 },
  { a: 'warlock', b: 'phantom_lancer', ability: 'Fatal Bonds + Juxtapose', label: 'Bonds multiply the illusion spread', detail: 'Fatal Bonds links enemies so damage to one is shared; Phantom Lancer’s illusions create many damage instances across the linked group.', execution: 'Warlock applies Bonds before the illusion wave connects; PL should spread pressure rather than focus one target.', risk: 'Bonds has a limited duration and the illusion damage is spread thin; AoE clear can reset the board.', strength: 3 },
  { a: 'warlock', b: 'meepo', ability: 'Fatal Bonds + Divided We Stand', label: 'Many bodies, shared damage', detail: 'Fatal Bonds turns Meepo’s multiple damage instances into shared damage across the enemy team.', execution: 'Bonds first, then Meepo commits with Poof and his clones; the golem can add another body.', risk: 'Meepo is vulnerable to AoE and the pair has no reliable save; a bad fight can erase the clone stack.', strength: 2 },
  { a: 'wisp', b: 'tiny', ability: 'Tether + Relocate + Toss', label: 'Global burst delivery', detail: 'Io tethers Tiny, relocates him onto a target, and Tiny delivers Avalanche/Toss burst with Overcharge’s attack speed.', execution: 'Io must communicate the Relocate timing; Tiny needs a target that can be burst before the return timer.', risk: 'Relocate commits both heroes; a failed gank leaves the pair deep in enemy territory.', strength: 3 },
  { a: 'wisp', b: 'gyrocopter', ability: 'Tether + Overcharge + Flak Cannon', label: 'A mobile AoE carry', detail: 'Overcharge and Tether give Gyrocopter the attack speed and sustain to keep Flak Cannon pressure on while repositioning.', execution: 'Io stays tethered to Gyro and uses Relocate to force a fight or escape; Gyro times Flak around the engage.', risk: 'If Io is controlled or killed first, Gyrocopter loses his sustain and mobility layer.', strength: 2 },
  { a: 'oracle', b: 'huskar', ability: 'False Promise + Berserker\'s Blood', label: 'Delay damage, then heal through it', detail: 'False Promise delays incoming damage while Huskar fights at low health, giving Oracle a window to heal him back up.', execution: 'Oracle casts False Promise before Huskar commits; the follow-up heal must land before the promise expires.', risk: 'Anti-heal and burst can still overwhelm the delayed window; the combo needs Oracle to stay safe.', strength: 3 },
  { a: 'dazzle', b: 'huskar', ability: 'Shallow Grave + Berserker\'s Blood', label: 'A carry that refuses to die', detail: 'Grave prevents Huskar from dying during his low-health damage window, forcing enemies to overcommit.', execution: 'Dazzle holds Grave until Huskar is genuinely threatened; Huskar should keep fighting while the grave is active.', risk: 'Grave does not stop disables or repositioning; the pair can still be kited and separated.', strength: 2 },
  { a: 'dazzle', b: 'medusa', ability: 'Shallow Grave + Mana Shield', label: 'A second health bar for the tank', detail: 'Medusa already turns mana into effective health; Grave adds a window where the enemy cannot finish her even after the shield breaks.', execution: 'Dazzle stays behind the frontline and graves Medusa when the enemy commits their burst.', risk: 'Mana burn and anti-heal pressure the plan; Dazzle is a high-priority target himself.', strength: 2 },
  { a: 'grimstroke', b: 'lion', ability: 'Soulbind + Finger of Death', label: 'Double the single-target lockdown', detail: 'Soulbind duplicates Lion’s single-target spells onto the linked hero, multiplying Hex, Earth Spike and Finger pressure.', execution: 'Grimstroke links the two key targets before Lion commits his cooldowns.', risk: 'Both supports are fragile and the link can be broken by positioning; a BKB carry can ignore the setup.', strength: 3 },
  { a: 'grimstroke', b: 'bane', ability: 'Soulbind + Fiend\'s Grip', label: 'Two targets, one grip', detail: 'Soulbind spreads Bane’s single-target control, turning a one-hero lockdown into a multi-hero problem.', execution: 'Link first, then Bane channels Fiend’s Grip on the primary target while the team covers the secondary.', risk: 'Both heroes are channel-dependent; enemy interrupts can collapse the entire sequence.', strength: 2 },
  { a: 'shadow_demon', b: 'mirana', ability: 'Disruption + Sacred Arrow', label: 'Banish into a guaranteed arrow', detail: 'Disruption removes a target from the fight for a moment, giving Mirana a stable window to line up Sacred Arrow.', execution: 'Shadow Demon disrupts the target and Mirana pre-aims the arrow at the return position.', risk: 'The timing is readable; a mobile enemy or a BKB activation can invalidate the setup.', strength: 2 },
  { a: 'bane', b: 'mirana', ability: 'Nightmare + Sacred Arrow', label: 'Sleep sets the arrow', detail: 'Nightmare holds a target still while Mirana lines up a long-duration Sacred Arrow.', execution: 'Bane sleeps the target and does not wake it until Mirana’s arrow is ready.', risk: 'Any stray damage wakes the target; the combo is easy to break with AoE.', strength: 1 },
  { a: 'kunkka', b: 'mirana', ability: 'X Marks the Spot + Sacred Arrow', label: 'Return to the arrow', detail: 'X Marks the Spot pulls the target back to a known point, making Mirana’s arrow much easier to land.', execution: 'Kunkka marks the target, then returns it as the arrow arrives.', risk: 'Requires precise timing and a target without spell immunity; the setup is visible to the enemy.', strength: 2 },
  { a: 'elder_titan', b: 'magnataur', ability: 'Natural Order + Reverse Polarity', label: 'Armor shred into a wombo', detail: 'Natural Order strips armor and magic resistance while RP holds the group, amplifying the team’s follow-up damage.', execution: 'Elder Titan’s spirit must apply Natural Order before Magnus commits; the team follows on the RP.', risk: 'Elder Titan’s setup is slow and the combo needs the team to be in range.', strength: 2 },
  { a: 'mars', b: 'dark_willow', ability: 'Arena of Blood + Bramble Maze', label: 'Lockdown inside the arena', detail: 'Arena of Blood limits movement, and Dark Willow layers roots and a delayed stun inside the arena walls.', execution: 'Mars creates the arena first; Dark Willow places Bramble and Crown on the trapped targets.', risk: 'Arena can also trap allies; the follow-up must be placed carefully and the enemy can still fight inside.', strength: 3 },
  { a: 'mars', b: 'kunkka', ability: 'Arena of Blood + Ghostship', label: 'A fixed battlefield for AoE', detail: 'Arena forces enemies into a small space where Kunkka’s Torrent and Ghostship are much harder to avoid.', execution: 'Mars spears or arena-locks the key targets, then Kunkka layers his area control.', risk: 'Both heroes need to commit into the arena; an enemy BKB or save can turn the trap around.', strength: 2 },
  { a: 'tusk', b: 'tiny', ability: 'Snowball + Toss', label: 'Delivery service for a boulder', detail: 'Snowball brings Tusk and an ally into the fight; Tiny follows with Avalanche and Toss on the isolated target.', execution: 'Tusk snowballs in with Tiny, then Tiny uses Avalanche before Toss to maximize the combo damage.', risk: 'The combo is short-ranged after the entry and can be interrupted by spell immunity or a save.', strength: 3 },
  { a: 'snapfire', b: 'tiny', ability: 'Firesnap Cookie + Toss', label: 'Cookie-launched burst', detail: 'Firesnap Cookie can reposition Tiny into the fight, where his Avalanche and Toss deliver the damage.', execution: 'Snapfire cookies Tiny toward the target; Tiny commits once the leap is confirmed.', risk: 'The entry is telegraphed and relies on Tiny surviving the landing.', strength: 2 },
  { a: 'phoenix', b: 'enigma', ability: 'Supernova + Black Hole', label: 'Two eggs the enemy must answer', detail: 'Black Hole holds enemies in place while Supernova charges, forcing the enemy to choose between breaking the channel and killing the egg.', execution: 'Enigma starts Black Hole first, then Phoenix dives in and channels Supernova on the held group.', risk: 'Both ultimates are long-cooldown commitments; a single save or immunity can waste the pair.', strength: 3 },
  { a: 'abaddon', b: 'huskar', ability: 'Aphotic Shield + Berserker\'s Blood', label: 'Shield the low-health bruiser', detail: 'Aphotic Shield absorbs damage and dispels debuffs, giving Huskar a cleaner window to fight at low health.', execution: 'Abaddon shields Huskar as he commits; the shield should be used before the disabling spell lands.', risk: 'Anti-heal and break effects can still reduce Huskar’s value; the shield has a long cooldown.', strength: 2 },
  { a: 'treant', b: 'spectre', ability: 'Living Armor + Haunt', label: 'Global sustain for a global carry', detail: 'Living Armor can reach Spectre anywhere on the map, keeping her alive through the early fights she joins with Haunt.', execution: 'Treant watches Spectre’s Haunt timing and pre-casts armor on her target area.', risk: 'The armor is a temporary buffer, not a save; Spectre still needs items to carry the late game.', strength: 2 },
  { a: 'beastmaster', b: 'lycan', ability: 'Summon Razorback + Summon Wolves', label: 'Zoo tempo', detail: 'Two summon cores create an overwhelming early objective army that can take towers before the enemy groups.', execution: 'Both heroes stack summons on the same lane and convert a kill into a tower or Roshan.', risk: 'AoE clear and strong lane defense can blunt the wave; the pair lacks a reliable late-game teamfight.', strength: 2 },
  { a: 'chen', b: 'beastmaster', ability: 'Holy Persuasion + Summon Razorback', label: 'Early creep army', detail: 'Chen’s persuaded creeps and Beastmaster’s summons create a large early pressure force and strong aura coverage.', execution: 'Chen stacks creeps before the push; Beastmaster provides the aura and tower damage.', risk: 'The army is vulnerable to AoE and the supports are fragile if the push stalls.', strength: 2 },
  { a: 'razor', b: 'drow_ranger', ability: 'Static Link + Precision Aura', label: 'Damage drain protects the ranged carry', detail: 'Razor’s Static Link reduces enemy physical damage while Drow’s aura amplifies the team’s ranged damage.', execution: 'Razor links the enemy carry; Drow plays behind the frontline and converts the aura into structure pressure.', risk: 'Both heroes want to stand their ground; mobile dive can bypass the frontline.', strength: 1 },
  { a: 'zuus', b: 'spectre', ability: 'Thundergod\'s Wrath + Haunt', label: 'Global damage convergence', detail: 'Zeus’s global damage and vision pressure combine with Spectre’s Haunt to finish low-health targets anywhere on the map.', execution: 'Spectre uses Haunt to reveal and engage; Zeus follows with global damage on the exposed targets.', risk: 'Both heroes are fragile early and the combo requires levels; enemy sustain can blunt the global burst.', strength: 2 },
];

export const CURATED_COMBOS: CuratedCombo[] = [
  {
    heroes: ['magnataur', 'sven', 'kunkka'],
    name: 'The cleave pocket',
    abilities: ['Reverse Polarity', 'Ghostship', 'God\'s Strength', 'Great Cleave'],
    detail: 'RP gathers the enemy team, Ghostship and Torrent keep them in place, and Sven cleaves through the cluster.',
    execution: 'Magnus engages first, Kunkka layers the ship, Sven commits after the RP is confirmed.',
    risk: 'Three long cooldowns and no reliable save; a BKB carry can survive the first window.',
  },
  {
    heroes: ['enigma', 'disruptor', 'leshrac'],
    name: 'Black Hole storm',
    abilities: ['Black Hole', 'Static Storm', 'Pulse Nova'],
    detail: 'Black Hole holds the group inside Static Storm while Leshrac’s Pulse Nova and Lightning Storm add continuous AoE damage.',
    execution: 'Enigma starts the fight, Disruptor places Static Storm on the hole, Leshrac stays at the edge of the fight.',
    risk: 'Enigma’s channel can be interrupted from outside the hole; the supports are vulnerable once the ultimates end.',
  },
  {
    heroes: ['faceless_void', 'invoker', 'kunkka'],
    name: 'Time-locked cataclysm',
    abilities: ['Chronosphere', 'Sun Strike', 'Ghostship', 'Torrent'],
    detail: 'Chronosphere freezes a group while Invoker and Kunkka layer delayed AoE damage into the sphere.',
    execution: 'Void commits first; Invoker queues Sun Strike and Kunkka pre-places Torrent.',
    risk: 'Chrono can freeze allies; the combo needs precise placement and avoids catching the damage dealers.',
  },
  {
    heroes: ['dark_seer', 'sven', 'magnataur'],
    name: 'Vacuum wall cleave',
    abilities: ['Vacuum', 'Wall of Replica', 'Reverse Polarity', 'Great Cleave'],
    detail: 'Vacuum and RP stack the enemy team, Wall adds clones, and Sven’s cleave converts the cluster into damage.',
    execution: 'Dark Seer vacuums first, Magnus follows with RP, Sven commits with God’s Strength.',
    risk: 'Requires several heroes to land their engage; spread targets or a pre-emptive BKB can defuse it.',
  },
  {
    heroes: ['warlock', 'phantom_lancer', 'undying'],
    name: 'Bonds of the undying army',
    abilities: ['Fatal Bonds', 'Juxtapose', 'Tombstone'],
    detail: 'Fatal Bonds turns the illusion chip damage into shared damage while Tombstone extends the fight and spawns more bodies.',
    execution: 'Warlock applies Bonds before PL commits; Undying places Tombstone behind the fight.',
    risk: 'AoE clear and anti-sustain can reset the army; the composition is vulnerable to being split.',
  },
  {
    heroes: ['mars', 'dark_willow', 'kunkka'],
    name: 'Arena of the drowned',
    abilities: ['Arena of Blood', 'Bramble Maze', 'Cursed Crown', 'Ghostship'],
    detail: 'The arena limits movement, Bramble and Crown layer control inside it, and Ghostship adds a delayed teamfight swing.',
    execution: 'Mars traps the key targets, Dark Willow layers control, Kunkka follows with the ship.',
    risk: 'The arena can trap allies and the follow-up has long cooldowns; BKB can still break the control chain.',
  },
  {
    heroes: ['grimstroke', 'lion', 'bane'],
    name: 'Double lockdown',
    abilities: ['Soulbind', 'Hex', 'Earth Spike', 'Fiend\'s Grip'],
    detail: 'Soulbind duplicates single-target control, letting the supports remove two heroes from the fight at once.',
    execution: 'Grimstroke links the priority targets, then Lion and Bane layer their disables.',
    risk: 'All three heroes are fragile and channel-dependent; a single interrupt can collapse the sequence.',
  },
  {
    heroes: ['beastmaster', 'lycan', 'furion'],
    name: 'The zoo',
    abilities: ['Summon Razorback', 'Summon Wolves', 'Nature\'s Call', 'Teleportation'],
    detail: 'Three summon cores create simultaneous map pressure, forcing the enemy to divide their defenses.',
    execution: 'Push two lanes with summons, use the third hero to threaten Roshan or the opposite tower.',
    risk: 'Strong AoE clear and disciplined defense can stall the push; the draft lacks a conventional teamfight.',
  },
  {
    heroes: ['phoenix', 'enigma', 'tidehunter'],
    name: 'Three fight-winners',
    abilities: ['Supernova', 'Black Hole', 'Ravage'],
    detail: 'Three overlapping teamfight ultimates give the draft multiple independent ways to start and win a fight.',
    execution: 'Use one ultimate to force the fight, then layer the next one as the enemy commits.',
    risk: 'Long cooldowns and heavy commitment; if the ultimates are wasted, the team has little sustained damage.',
  },
  {
    heroes: ['oracle', 'huskar', 'dazzle'],
    name: 'The unkillable bruiser',
    abilities: ['False Promise', 'Shallow Grave', 'Berserker\'s Blood'],
    detail: 'Three layers of damage delay and death prevention let Huskar fight at low health for an extended window.',
    execution: 'Oracle and Dazzle hold their saves; Huskar commits first and fights around his low-health resistance.',
    risk: 'Anti-heal and Break effects reduce the plan; the supports must stay in range to save.',
  },
  {
    heroes: ['snapfire', 'tiny', 'tusk'],
    name: 'Delivery service',
    abilities: ['Firesnap Cookie', 'Snowball', 'Avalanche', 'Toss'],
    detail: 'Cookie and Snowball deliver Tiny into the fight, where Avalanche and Toss provide immediate burst.',
    execution: 'Snapfire or Tusk initiates the delivery; Tiny chains Avalanche before Toss.',
    risk: 'The entry is telegraphed; a save or spell immunity can absorb the burst.',
  },
  {
    heroes: ['naga_siren', 'warlock', 'leshrac'],
    name: 'Song into the storm',
    abilities: ['Song of the Siren', 'Fatal Bonds', 'Pulse Nova'],
    detail: 'Song of the Siren resets or starts the fight, Bonds links the enemy team, and Pulse Nova converts the grouped targets into AoE damage.',
    execution: 'Naga sings to set the position, Warlock applies Bonds, Leshrac commits while the group is controlled.',
    risk: 'Song can also save the enemy from damage if timed poorly; the combo needs calibrated communication.',
  },
];

export const FRICTIONS: Friction[] = [
  {
    a: 'antimage',
    b: 'medusa',
    label: 'Two hard carries, one clock',
    detail: 'Both heroes want protected farm and a late-game clock. Picking both usually leaves the early map under-defended and splits the team’s resources.',
    compensation: 'Give one side a tempo core or an early-pressuring support; decide which carry gets the safe lane and which takes a less greedy role.',
  },
  {
    a: 'spectre',
    b: 'terrorblade',
    label: 'Competing late-game economies',
    detail: 'Spectre and Terrorblade both scale through farm and illusions, but neither provides a reliable early fight without items.',
    compensation: 'Add a strong laner and an initiator who can create space; avoid drafting another farming core.',
  },
  {
    a: 'zuus',
    b: 'tinker',
    label: 'Mana-hungry spell cores',
    detail: 'Both heroes want mana, levels and a protected casting position. Together they can lack a frontline and a reliable way to start fights.',
    compensation: 'Pair them with a durable initiator and a save support; do not add a third low-mobility caster.',
  },
  {
    a: 'legion_commander',
    b: 'bane',
    label: 'Overlapping single-target lockdown',
    detail: 'Both heroes want to remove one target from the fight with a long single-target commitment. If they choose different targets, the team’s damage is split.',
    compensation: 'Assign primary and secondary targets before the fight; add AoE damage to punish the rest of the enemy team.',
  },
  {
    a: 'doom_bringer',
    b: 'bane',
    label: 'Two shutdown tools, one damage window',
    detail: 'Doom and Fiend’s Grip are both expensive single-target commitments. Using both on the same hero wastes one; using them on different heroes may leave neither dead.',
    compensation: 'Use one to start and one to counter-initiate; add a reliable follow-up damage core.',
  },
  {
    a: 'faceless_void',
    b: 'enigma',
    label: 'Long-cooldown fight overlap',
    detail: 'Both heroes provide a fight-winning ultimate with a long cooldown. Chronosphere can also freeze allies, making a simultaneous Black Hole sequence difficult to execute.',
    compensation: 'Stagger the ultimates: use one to force a fight and hold the other for the enemy’s counter-commitment.',
  },
  {
    a: 'furion',
    b: 'broodmother',
    label: 'Split-push overlap',
    detail: 'Both heroes want to pressure side lanes rather than group. That can be strong macro play, but it leaves the teamfight plan thin if the enemy forces mid.',
    compensation: 'Add a strong teamfight ultimate and a durable frontline; coordinate which side lane each hero owns.',
  },
  {
    a: 'life_stealer',
    b: 'ursa',
    label: 'Close-range single-target carries',
    detail: 'Both heroes need to reach a target and stay on it. Enemy kiting, saves and disables can neutralize both at the same time.',
    compensation: 'Add a ranged damage threat and a reliable catch hero so the enemy cannot simply kite the melee cores.',
  },
  {
    a: 'silencer',
    b: 'skywrath_mage',
    label: 'Fragile caster overlap',
    detail: 'Both supports are high-value, low-mobility casters. Together they can struggle to provide a frontline or survive a committed dive.',
    compensation: 'Add a durable offlaner and a save support; keep one caster behind the other rather than stacking them in the same lane.',
  },
  {
    a: 'techies',
    b: 'tinker',
    label: 'Area denial without a front line',
    detail: 'Both heroes prefer to control space from range. If the enemy has a durable initiator, the pair can be run over before their zoning matters.',
    compensation: 'Add a frontline initiator and a save; place defensive mines around the team’s actual fighting position, not only the tower line.',
  },
];

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export const SYNERGY_INDEX = new Map(CURATED_SYNERGIES.map((pair) => [pairKey(pair.a, pair.b), pair]));
export const FRICTION_INDEX = new Map(FRICTIONS.map((pair) => [pairKey(pair.a, pair.b), pair]));
