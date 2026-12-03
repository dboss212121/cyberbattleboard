/**
 * CyberBattleBoard — Headless Rule Engine Unit Tests
 * Runs purely in Node with zero browser/DOM dependency.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { PHASE, PLAYER } from '../js/core/constants.js';
import { createCardInstance } from '../js/core/cardsData.js';
import { CyberBattleGame } from '../js/core/game.js';
import { validateFlipPlacement, evaluateVictoryState } from '../js/engine/rules.js';
import { aiChooseRapidUplinkDiscard, aiChooseShieldReaction, aiPlanAction } from '../js/ai/ai.js';

function createSeededRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('50x50 board initializes with full backlines, landmarks, and symmetrical opening hands', () => {
  const game = new CyberBattleGame({ presetId: 'classic', mode: 'ai', humanSide: PLAYER.P2, rng: createSeededRng(1) });
  assert.equal(game.board.size, 50);

  const counts = game.board.getTileCounts();
  assert.equal(counts.p1, 50, 'P1 starts controlling all 50 tiles of Row 1');
  assert.equal(counts.p2, 50, 'P2 starts controlling all 50 tiles of Row 50');

  for (let c = 0; c < 50; c++) {
    assert.equal(game.board.getOwner(0, c), PLAYER.P1);
    assert.equal(game.board.getOwner(49, c), PLAYER.P2);
  }

  assert.equal(game.board.relayNodes.length, 6);
  assert.equal(game.board.forgeCoreCells.length, 4); // single 2x2 contested Center Forge Core
  assert.equal(game.board.tradingPostCells.length, 16); // four 2x2 pads
  assert.equal(game.players[PLAYER.P1].hand.length, 5);
  assert.equal(game.players[PLAYER.P2].hand.length, 5);
});

test('Placement rules enforce ADJACENT vs FREE vs ENEMY_ONLY, Pistol 2-tile Adjacent, and Neural Overclock reach', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(2) });
  const p2 = game.players[PLAYER.P2];

  const pistol = createCardInstance('pistol'); // ADJACENT rotatable 2-tile domino
  const shotgun = createCardInstance('shotgun'); // ADJACENT 3x3
  const grenade = createCardInstance('grenade'); // FREE 3x3
  const spy = createCardInstance('spy'); // ENEMY_ONLY

  // Pistol far from P2 backline should be invalid; adjacent to row 49 should be valid with 2 cells
  assert.equal(validateFlipPlacement(game.board, p2, pistol, 25, 25, 0).valid, false);
  const pistolNear = validateFlipPlacement(game.board, p2, pistol, 48, 25, 0);
  assert.equal(pistolNear.valid, true);
  assert.equal(pistolNear.cells.length, 2);

  // Shotgun far from row 49 (P2 backline) should be invalid
  const farCheck = validateFlipPlacement(game.board, p2, shotgun, 25, 25, 0);
  assert.equal(farCheck.valid, false);

  // Shotgun at row 47 touches row 49 -> valid
  const nearCheck = validateFlipPlacement(game.board, p2, shotgun, 47, 25, 0);
  assert.equal(nearCheck.valid, true);
  assert.equal(nearCheck.cells.length, 9);

  // Grenade anywhere (off Forge Core) -> valid
  assert.equal(validateFlipPlacement(game.board, p2, grenade, 20, 20, 0).valid, true);

  // Spy on neutral -> invalid; Spy on P1 row 0 -> valid
  assert.equal(validateFlipPlacement(game.board, p2, spy, 25, 25, 0).valid, false);
  const spyValid = validateFlipPlacement(game.board, p2, spy, 0, 10, 0);
  assert.equal(spyValid.valid, true);
  assert.equal(spyValid.cells.length, 20); // capped at balanced spyMaxTiles

  // Neural Overclock extends ADJACENT reach by +2
  const singleAdj = { ...createCardInstance('trident'), pattern: 'single' };
  assert.equal(validateFlipPlacement(game.board, p2, singleAdj, 46, 25, 0).valid, false);
  p2.upgrades.add('neural_overclock');
  assert.equal(validateFlipPlacement(game.board, p2, singleAdj, 46, 25, 0).valid, true);
});

test('Relay Node capture unleashes a 25-tile diamond cascade on 50x50', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(3) });
  game.beginTurn();
  const p2 = game.players[PLAYER.P2];
  const drone = createCardInstance('drone');
  p2.hand.push(drone);

  const relay = game.board.relayNodes[4]; // Row ~40
  const res = game.playFlipCard(drone.uid, relay.r, relay.c, 0);
  assert.equal(res.ok, true);
  const flipEv = res.events.find((e) => e.type === 'flip_resolved');
  assert.equal(flipEv.triggeredRelays.length, 1);
  assert.equal(flipEv.totalFlipped, 25); // 1 relay + 24 surrounding diamond tiles = 25
});

test('All 4 Shield cards (Cancel, Minimize, Deflect, Reflect) correctly modify Railgun & Tech attacks', () => {
  // 1. CANCEL Railgun
  {
    const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(10) });
    game.beginTurn();
    const p2 = game.players[PLAYER.P2];
    const p1 = game.players[PLAYER.P1];
    const rail = createCardInstance('railgun');
    const cancel = createCardInstance('cancel');
    p2.hand.push(rail);
    p1.addShield(cancel);

    const res = game.playFlipCard(rail.uid, 49, 10, 0);
    assert.equal(game.phase, PHASE.SHIELD_REACTION);
    const react = game.resolveShieldReaction(cancel.uid);
    assert.equal(react.ok, true);
    assert.equal(react.events.some((e) => e.type === 'flip_resolved'), false);
    assert.equal(p1.shields.length, 0);
  }

  // 2. MINIMIZE Railgun clips 50 tiles down to 12
  {
    const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(11) });
    game.beginTurn();
    const p2 = game.players[PLAYER.P2];
    const p1 = game.players[PLAYER.P1];
    const rail = createCardInstance('railgun');
    const min = createCardInstance('minimize');
    p2.hand.push(rail);
    p1.addShield(min);

    game.playFlipCard(rail.uid, 48, 25, 0);
    const react = game.resolveShieldReaction(min.uid);
    const flipEv = react.events.find((e) => e.type === 'flip_resolved');
    assert.equal(flipEv.totalFlipped, 12);
  }

  // 3. DEFLECT rotates horizontal Railgun into a vertical Column
  {
    const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(12) });
    game.beginTurn();
    const p2 = game.players[PLAYER.P2];
    const p1 = game.players[PLAYER.P1];
    const rail = createCardInstance('railgun');
    const dfl = createCardInstance('deflect');
    p2.hand.push(rail);
    p1.addShield(dfl);

    game.playFlipCard(rail.uid, 48, 25, 0); // rot 0 = row
    const react = game.resolveShieldReaction(dfl.uid);
    const flipEv = react.events.find((e) => e.type === 'flip_resolved');
    assert.equal(flipEv.rotation % 2, 1, 'Deflected horizontal Railgun becomes vertical column');
  }

  // 4. REFLECT bounces Tech card right back onto caster!
  {
    const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(13) });
    game.beginTurn();
    const p2 = game.players[PLAYER.P2];
    const p1 = game.players[PLAYER.P1];
    const jam = createCardInstance('skip_draw');
    const rfl = createCardInstance('reflect');
    p2.hand.push(jam);
    p1.addShield(rfl);

    game.playTechCard(jam.uid);
    assert.equal(game.phase, PHASE.SHIELD_REACTION);
    game.resolveShieldReaction(rfl.uid);
    assert.equal(p2.skipDraw, true, 'Reflected Uplink Jam hits the caster instead!');
    assert.equal(p1.skipDraw, false);
  }
});

test('Trading Post discounts stack (Trade Optimizer + on-board Trading Post -> min 1 card)', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(20) });
  const p2 = game.players[PLAYER.P2];

  assert.equal(game.markets.getTradingPostCost(game.board, p2), 3);

  p2.upgrades.add('trade_optimizer');
  assert.equal(game.markets.getTradingPostCost(game.board, p2), 2);

  // Claim 1 Trading Post tile on the board
  const tp = game.board.tradingPostCells[0];
  game.board.setOwner(tp.r, tp.c, PLAYER.P2);
  assert.equal(game.markets.getTradingPostCost(game.board, p2), 1);

  game.beginTurn();
  const offer = game.markets.tradingPostOffers[0];
  const res = game.buyTradingPost(offer.uid, [p2.hand[0].uid]);
  assert.equal(res.ok, true);
  assert.ok(p2.hand.some((c) => c.uid === offer.uid));
});

test('Shield Accelerator allows buying a Shield without losing turn action', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(21) });
  const p2 = game.players[PLAYER.P2];
  p2.upgrades.add('shield_accelerator');
  game.beginTurn();

  const shieldOffer = game.markets.shieldDraftOptions[0];
  const sac = [p2.hand[0].uid, p2.hand[1].uid];
  const res = game.buyShield(shieldOffer.uid, sac);
  assert.equal(res.ok, true);
  assert.equal(res.consumesAction, false);
  assert.equal(game.activePlayerId, PLAYER.P2, 'Still P2 turn after free Shield Accelerator purchase!');
  assert.equal(p2.shields.length, 1);
});

test('Upgrade Forge requires Center Forge Core (immune to FREE drops) + >=3 cards + discards full hand', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(22) });
  const p2 = game.players[PLAYER.P2];
  game.beginTurn();

  // Blocked without Center Forge Core control
  const blocked = game.purchaseUpgrade('rapid_uplink');
  assert.equal(blocked.ok, false);

  // Free-placement Drone directly on Center Forge Core must be rejected
  const core = game.board.forgeCoreCells[0];
  const drone = createCardInstance('drone');
  const freeCheck = validateFlipPlacement(game.board, p2, drone, core.r, core.c, 0);
  assert.equal(freeCheck.valid, false);

  // Free-placement Grenade overlapping Forge Core must NOT flip any Forge Core tiles
  const grenade = createCardInstance('grenade');
  p2.hand.push(grenade);
  const gRes = game.playFlipCard(grenade.uid, core.r - 1, core.c - 1, 0);
  assert.equal(gRes.ok, true);
  assert.equal(game.board.controlsForgeCore(PLAYER.P2), false, 'Free Grenade cannot capture Forge Core tiles');

  // Switch back to P2 and bridge an adjacent tile next to the Forge Core, then capture with Adjacent Pistol
  game.activePlayerId = PLAYER.P2;
  game.phase = PHASE.ACTION;
  game.board.setOwner(core.r + 2, core.c, PLAYER.P2); // adjacent below the 2x2 core
  const pistol = createCardInstance('pistol');
  p2.hand.push(pistol);
  const pRes = game.playFlipCard(pistol.uid, core.r + 1, core.c, 1); // vertical domino touching core.r+2
  assert.equal(pRes.ok, true);
  assert.equal(game.board.controlsForgeCore(PLAYER.P2), true, 'Adjacent Pistol captures Center Forge Core');

  // Now P2 controls the Forge Core; with >=3 cards in hand (no Pistol needed), forging succeeds!
  game.activePlayerId = PLAYER.P2;
  game.phase = PHASE.ACTION;
  while (p2.hand.length < 3) p2.hand.push(createCardInstance('trident'));
  const res = game.purchaseUpgrade('rapid_uplink');
  assert.equal(res.ok, true);
  assert.equal(p2.hasUpgrade('rapid_uplink'), true);
  assert.equal(p2.hand.length, 1, 'Discarded whole hand and drew 1 reboot card');
});

test('Dual Victory Conditions require BOTH Condition 1 (Home Rows) AND Condition 2A (Midline) or 2B (Enemy Backline)', () => {
  const game = new CyberBattleGame({ presetId: 'classic', rng: createSeededRng(30) });

  // Give P2 majority of BOTH middle rows 25 & 26 ONLY -> should NOT win yet without Condition 1!
  for (let c = 0; c < 30; c++) {
    game.board.setOwner(24, c, PLAYER.P2);
    game.board.setOwner(25, c, PLAYER.P2);
  }
  let vic = evaluateVictoryState(game.board);
  assert.equal(vic.players[PLAYER.P2].cond2AMet, true);
  assert.equal(vic.players[PLAYER.P2].cond1Met, false);
  assert.equal(vic.winner, PLAYER.NONE);

  // Now give P2 control of 12 Home Rows (Rows 39..50, 15 tiles each) -> BOTH conditions met -> WIN!
  for (let r = 38; r < 50; r++) {
    for (let c = 0; c < 15; c++) {
      game.board.setOwner(r, c, PLAYER.P2);
    }
  }
  vic = evaluateVictoryState(game.board);
  assert.equal(vic.players[PLAYER.P2].cond1Met, true);
  assert.equal(vic.players[PLAYER.P2].cond2AMet, true);
  assert.equal(vic.winner, PLAYER.P2);
  assert.equal(vic.winType, 'MIDLINE_DOMINATION');

  // Test Condition 2B: clear midline, breach P1 back row (Row 0) -> BACKLINE_BREACH win!
  for (let c = 0; c < 30; c++) {
    game.board.setOwner(24, c, PLAYER.NONE);
    game.board.setOwner(25, c, PLAYER.NONE);
    game.board.setOwner(0, c, PLAYER.P2);
  }
  vic = evaluateVictoryState(game.board);
  assert.equal(vic.players[PLAYER.P2].cond2AMet, false);
  assert.equal(vic.players[PLAYER.P2].cond2BMet, true);
  assert.equal(vic.winner, PLAYER.P2);
  assert.equal(vic.winType, 'BACKLINE_BREACH');
});

test('Full headless AI-vs-AI match runs smoothly for 40 turns with zero errors', () => {
  const game = new CyberBattleGame({
    presetId: 'classic',
    mode: 'ai',
    humanSide: PLAYER.P2,
    aiPersonalityId: 'vex9',
    rng: createSeededRng(99),
  });
  game.players[PLAYER.P2].isAI = true;
  game.players[PLAYER.P2].personalityId = 'kraken';

  let turns = 0;
  while (game.phase !== PHASE.GAME_OVER && turns < 40) {
    turns++;
    const begin = game.beginTurn();
    if (game.phase === PHASE.GAME_OVER || begin.autoSkippedTurn) continue;

    const active = game.getActivePlayer();
    if (game.phase === PHASE.RAPID_UPLINK_DISCARD) {
      const dropUid = aiChooseRapidUplinkDiscard(game, active);
      const r = game.resolveRapidUplinkDiscard(dropUid);
      assert.equal(r.ok, true);
    }

    // Allow up to 2 steps in case Shield Accelerator free action triggers
    for (let step = 0; step < 2 && game.activePlayerId === active.id && game.phase === PHASE.ACTION; step++) {
      const plan = aiPlanAction(game, active);
      let res;
      if (plan.type === 'flip') {
        res = game.playFlipCard(plan.cardUid, plan.row, plan.col, plan.rotation);
      } else if (plan.type === 'tech') {
        res = game.playTechCard(plan.cardUid);
      } else if (plan.type === 'trade') {
        res = game.buyTradingPost(plan.offerUid, plan.sacrificeUids);
      } else if (plan.type === 'buy_shield') {
        res = game.buyShield(plan.shieldUid, plan.sacrificeUids);
      } else if (plan.type === 'upgrade') {
        res = game.purchaseUpgrade(plan.upgradeKey);
      } else {
        res = game.passAndRecharge();
      }
      assert.equal(res.ok, true, `AI action ${plan.type} failed: ${res.error}`);

      if (game.phase === PHASE.SHIELD_REACTION) {
        const def = game.players[game.pendingAction.defenderId];
        const shieldUid = aiChooseShieldReaction(game, def, game.pendingAction);
        const sRes = game.resolveShieldReaction(shieldUid);
        assert.equal(sRes.ok, true);
      }
    }
  }

  const finalCounts = game.board.getTileCounts();
  assert.ok(finalCounts.p1 + finalCounts.p2 > 220, 'Substantial territory expansion occurred on 50x50 board');
});

test('Quick-Cast Yellow Tech cards grant a free bonus action (1/turn) without losing board placement', () => {
  const game = new CyberBattleGame({ presetId: 'classic', humanSide: PLAYER.P2, rng: createSeededRng(77) });
  game.beginTurn();
  const p2 = game.players[PLAYER.P2];
  const scan = createCardInstance('reveal_hand');
  const purge = createCardInstance('force_discard');
  p2.hand.push(scan, purge);

  // 1st Quick-Cast Tech card does NOT end P2's turn!
  const res1 = game.playTechCard(scan.uid);
  assert.equal(res1.ok, true);
  assert.equal(game.activePlayerId, PLAYER.P2, 'Still P2 turn after 1st Quick-Cast Tech!');
  assert.equal(p2.usedFreeTechThisTurn, true);

  // 2nd Tech card on the same turn consumes primary action and passes turn
  const res2 = game.playTechCard(purge.uid);
  assert.equal(res2.ok, true);
  assert.equal(game.activePlayerId, PLAYER.P1, '2nd Tech card in same turn ends turn as primary action');
});

test('Authoritative P2P exportSnapshot / importSnapshot preserves complete board, hands, shields, and markets', () => {
  const host = new CyberBattleGame({ presetId: 'classic', mode: 'p2p', humanSide: PLAYER.P2, rng: createSeededRng(88) });
  host.beginTurn();
  const p2 = host.players[PLAYER.P2];
  const grenade = createCardInstance('grenade');
  p2.hand.push(grenade);
  host.playFlipCard(grenade.uid, 20, 20, 0);

  const snap = JSON.parse(JSON.stringify(host.exportSnapshot()));
  const guest = new CyberBattleGame({ presetId: 'classic', mode: 'p2p', humanSide: PLAYER.P1, rng: createSeededRng(1) });
  guest.importSnapshot(snap);

  assert.equal(guest.turnNumber, host.turnNumber);
  assert.equal(guest.activePlayerId, host.activePlayerId);
  assert.equal(guest.board.getOwner(20, 20), PLAYER.P2);
  assert.equal(guest.players[PLAYER.P2].hand.length, host.players[PLAYER.P2].hand.length);
  assert.equal(guest.markets.tradingPostOffers[0].uid, host.markets.tradingPostOffers[0].uid);
});

