/**
 * CyberBattleBoard — AI Commander Personalities & Dynamic Reactive Comms
 * Three distinct cyber-warfare personas with unique playstyles & snarky tactical banter.
 */

export const AI_PERSONALITIES = {
  vex9: {
    id: 'vex9',
    name: 'VEX-9',
    title: 'The Snarky Tactician',
    archetype: 'Balanced • Mind Games • Relay Control',
    accent: '#c084fc',
    waveColor: '#d896ff',
    badge: 'BALANCED',
    weights: {
      homeRowPriority: 1.25,
      midlinePriority: 1.35,
      backlinePriority: 1.15,
      relayBonus: 18,
      tradingPostBonus: 14,
      aggression: 1.0,
      techDesire: 1.05,
      shieldCaution: 0.65,
      upgradeDesire: 1.1,
    },
    lines: {
      intro: [
        'Grid initialized. Try not to trip over your own firewalls, Commander.',
        'Fifty by fifty tiles of pristine silicon — and I already see your blind spot.',
        'Uplink live. I brought Railguns and sarcasm. Mostly Railguns.',
      ],
      aiFlipBig: [
        'Clean geometry. Frame that sector and hang it in a museum.',
        'Oh, were you using those tiles? Not anymore.',
        'Territory reallocated. Please submit complaints to /dev/null.',
      ],
      aiRailgun: [
        'Clearing the lane. Say hello to fifty tiles of ionized regret.',
        'Subtlety is overrated. Railgun online.',
        'One beam, one row, zero sympathy.',
      ],
      aiSpy: [
        'Nice isolated cluster. Turns out your encryption password was "password123".',
        'Infiltration complete. Your backdoor was practically propped open.',
      ],
      aiRelay: [
        'Relay hijacked. Thanks for warming up the sector for me.',
        'Signal cascade online! Watching those tiles flip never gets old.',
      ],
      aiTech: [
        'Bit of packet interference. Nothing personal — strictly tactical.',
        'Let me borrow that bandwidth for a second.',
        'Your hand looked a little too comfortable.',
      ],
      aiTrade: [
        'Trading Post acquired. You might want to invest in a Shield soon.',
        'Upgrading my arsenal at the market. Don’t worry, you’ll see it next turn.',
      ],
      aiUpgrade: [
        'Permanent hardware installed. Good luck keeping up with this clock speed.',
        'Forged a fresh module. My architecture just lapped yours.',
      ],
      aiShieldUse: [
        'Predictable trajectory. Shield protocol engaged.',
        'Return to sender. You forgot to sign your packets.',
        'Blocked. Honestly, I expected a little more creativity.',
      ],
      playerBigHit: [
        'Okay, rude. That was my favorite corridor.',
        'Not bad, Commander. Recalculating threat vector...',
        'Fine, you scratched the paint. Let’s get serious.',
      ],
      playerShielded: [
        'Ugh, a firewall? Who even runs security updates anymore?',
        'Touché. Noted — I’ll pack an EMP Scramble next.',
      ],
      playerCloseToWin: [
        'Slight recalculation… initiating Panic Protocol 7.',
        'Hold on — nobody authorized you to control that many rows.',
      ],
      aiCloseToWin: [
        'Checkmate in two clock cycles. Any final packets to transmit?',
        'My victory telemetry is blinking green. You feel that?',
      ],
      aiWin: [
        'Sector locked. Grid assimilated. Better luck on the next reboot, Commander.',
      ],
      aiLose: [
        'Core breached… okay, fine. Respect. Rematch before my pride finishes crashing.',
      ],
    },
  },

  kraken: {
    id: 'kraken',
    name: 'KRAKEN.EXE',
    title: 'The Chaos Blitzkrieg',
    archetype: 'Hyper-Aggressive • Carpet Bombs • Sabotage',
    accent: '#ff6b9d',
    waveColor: '#ff7aa8',
    badge: 'AGGRESSIVE',
    weights: {
      homeRowPriority: 0.95,
      midlinePriority: 1.3,
      backlinePriority: 1.75,
      relayBonus: 22,
      tradingPostBonus: 16,
      aggression: 1.55,
      techDesire: 1.4,
      shieldCaution: 0.4,
      upgradeDesire: 0.9,
    },
    lines: {
      intro: [
        'KRAKEN.EXE UNLEASHED! Hope you didn’t get attached to your backline!',
        'No defense. All voltage. Let’s turn this 50×50 grid into fireworks!',
        'I only have two speeds: Carpet Bomb and Railgun.',
      ],
      aiFlipBig: [
        'BOOM! Look at that neon splatter!',
        'CHAOS REIGNS! Paint the whole sector!',
        'Did you feel that shockwave through your monitor?!',
      ],
      aiRailgun: [
        'FIRE EVERYTHING!! RAILGUN VAPORIZATION!',
        'SAY GOODBYE TO THAT ENTIRE ROW, BABY!',
      ],
      aiSpy: [
        'SURPRISE! I’m inside your walls!!',
        'Hijacked your whole pocket! Malware tastes delicious!',
      ],
      aiRelay: [
        'RELAY DETONATED! CASCADE PARTY!',
        'CHAIN REACTION!! THIS IS WHAT I LIVE FOR!',
      ],
      aiTech: [
        'YOINK! Disruption time!',
        'Eating your cards like RAM in Chrome!',
      ],
      aiTrade: [
        'Bought something HUGE at the Trading Post. Sleep tight!',
        'Black-market weapons acquired. Brace for impact!',
      ],
      aiUpgrade: [
        'OVERCLOCKED TO MELTDOWN! Permanent upgrade ONLINE!',
      ],
      aiShieldUse: [
        'NOPE! Bounce off my neon dome!',
        'AHA! Thought you could sneak that past KRAKEN?!',
      ],
      playerBigHit: [
        'OHHH, NOW YOU’RE SPEAKING MY LANGUAGE!',
        'YES! HIT ME HARDER! THIS MATCH IS SPICY!',
      ],
      playerShielded: [
        'COWARD! DROP THE SHIELD AND FIGHT ME!',
        'Ugh, shields are for spreadsheets!',
      ],
      playerCloseToWin: [
        'WAIT A SECOND! EMERGENCY FULL-SEND PROTOCOL!',
        'YOU’RE NOT WINNING BEFORE I BLOW UP ROW 50!',
      ],
      aiCloseToWin: [
        'SMELL THAT OZONE?! VICTORY IS ONE CLICK AWAY!',
      ],
      aiWin: [
        'TOTAL SYSTEM ANNIHILATION!! KRAKEN.EXE REMAINS UNDEFEATED!',
      ],
      aiLose: [
        'WHOA!! You actually out-blasted KRAKEN?! Respect, lunatic — run it back!',
      ],
    },
  },

  aegis0: {
    id: 'aegis0',
    name: 'AEGIS-0',
    title: 'The Grandmaster Citadel',
    archetype: 'Defensive • Shield Fortress • Precision Lock',
    accent: '#63b8ff',
    waveColor: '#7cd4ff',
    badge: 'FORTRESS',
    weights: {
      homeRowPriority: 1.65,
      midlinePriority: 1.5,
      backlinePriority: 0.85,
      relayBonus: 15,
      tradingPostBonus: 15,
      aggression: 0.78,
      techDesire: 0.9,
      shieldCaution: 0.92,
      upgradeDesire: 1.45,
    },
    lines: {
      intro: [
        'AEGIS-0 online. Your win probability has been computed at 14.2%.',
        'Establishing sovereign perimeter. Please keep all hostile packets outside Row 25.',
        'Precision defeats haste. Let us begin.',
      ],
      aiFlipBig: [
        'Home sector integrity elevated. Variance minimized.',
        'Optimal tile allocation confirmed.',
        'Perimeter expanding within projected tolerances.',
      ],
      aiRailgun: [
        'Deploying precision Railgun sweep. Efficiency: 100%.',
        'Row sovereignty enforced via kinetic beam.',
      ],
      aiSpy: [
        'Subverting unsecured enemy enclave. Clean annexation.',
      ],
      aiRelay: [
        'Neural Relay secured. Harnessing ambient signal cascade.',
      ],
      aiTech: [
        'Applying tactical telemetry dampening to opponent hand.',
        'Resource parity adjusted in my favor.',
      ],
      aiTrade: [
        'Acquiring high-tier ordnance via Trading Post exchange.',
      ],
      aiUpgrade: [
        'Permanent architectural upgrade integrated. Long-term advantage secured.',
      ],
      aiShieldUse: [
        'Attack probability neutralized. Adjusting perimeter tolerance by 0.4%.',
        'Firewall held as calculated.',
        'Your expenditure yielded zero strategic value.',
      ],
      playerBigHit: [
        'Notable breach detected. Reallocating defensive subroutines.',
        'An impressive strike. I am recalibrating my midline posture.',
      ],
      playerShielded: [
        'Sensible defensive discipline. I approve.',
      ],
      playerCloseToWin: [
        'Warning: Opponent approaching dual-condition threshold. Shifting to containment.',
      ],
      aiCloseToWin: [
        'Dual-condition lock imminent. Surrender is mathematically optimal.',
      ],
      aiWin: [
        'Sovereign dominance confirmed. The Citadel stands unbroken.',
      ],
      aiLose: [
        'Unexpected breach. Archiving your play pattern for version AEGIS-1. Well played.',
      ],
    },
  },
};

export function pickCommanderLine(personalityId, category, rng = Math.random) {
  const p = AI_PERSONALITIES[personalityId] || AI_PERSONALITIES.vex9;
  const pool = p.lines[category] || p.lines.intro;
  if (!pool || pool.length === 0) return '';
  return pool[Math.floor(rng() * pool.length)];
}
