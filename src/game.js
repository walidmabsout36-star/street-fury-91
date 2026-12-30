// STREET FURY '91 — Core 1991 CPS-1/Neo Geo 1v1 fighting game engine.
// Zero external assets. Crisp fixed-timestep simulation + rich pixel stages & juice.

import {
  GAME_WIDTH,
  GAME_HEIGHT,
  GROUND_Y,
  STAGE_MARGIN,
  FIXED_DT,
  MAX_FRAME_DT,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  STATES,
  MODES,
  DIFFICULTIES,
  PALETTE,
  FIGHTERS,
  STAGES,
  MOVES,
  DIFFICULTY_TUNING,
  COMBO_SCALING,
  getFighterById,
} from './constants.js';
import { drawFighter } from './fighters.js';

const GRAVITY = 1120;
const JUMP_VELOCITY = -455;
const PUSHBOX_HALF_W = 20;
const FIGHTER_HURT_H_STAND = 78;
const FIGHTER_HURT_H_CROUCH = 48;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function isEditableTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

export class StreetFuryGame {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    if (this.canvas) {
      this.canvas.width = GAME_WIDTH;
      this.canvas.height = GAME_HEIGHT;
    }
    if (this.ctx) {
      this.ctx.imageSmoothingEnabled = false;
    }

    const { audio = null, onStateChange = null, onHudUpdate = null } = options;
    this.audio = audio;
    this.onStateChange = typeof onStateChange === 'function' ? onStateChange : null;
    this.onHudUpdate = typeof onHudUpdate === 'function' ? onHudUpdate : null;

    // Loop & timing
    this.state = STATES.TITLE;
    this.previousStateBeforePause = STATES.FIGHTING;
    this.rafId = null;
    this.running = false;
    this.lastFrameTime = 0;
    this.accumulator = 0;
    this.elapsed = 0;

    // Match selection & ladder state
    this.mode = MODES.CPU;
    this.difficulty = DIFFICULTIES.NORMAL;
    this.p1Id = FIGHTERS[0].id;
    this.p2Id = FIGHTERS[1].id;
    this.stageIndex = 0;
    this.round = 1;
    this.roundTimer = ROUND_TIME_SECONDS;
    this.phaseTimer = 0;
    this.bannerText = '';
    this.winner = null; // 'p1' | 'p2' | 'draw' | null
    this.isArcadeClear = false;
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.p1BestCombo = 0;
    this.p2BestCombo = 0;
    this.arcadeOpponents = [];

    // Fighters & combat objects
    this.f1 = null;
    this.f2 = null;
    this.projectiles = [];
    this.particles = [];
    this.afterimages = [];
    this.callouts = [];
    this.shockwaves = [];

    // Camera & juice
    this.cameraX = 0;
    this.hitstopFrames = 0;
    this.shakeTimer = 0;
    this.shakeStrength = 0;
    this.flashTimer = 0;
    this.flashColor = PALETTE.white;

    // Inputs
    this._heldCodes = new Set();
    this._justPressed = new Set();
    this.touch = {
      left: false,
      right: false,
      up: false,
      down: false,
      punch: false,
      kick: false,
      special: false,
    };
    this._prevTouch = { punch: false, kick: false, special: false, up: false };

    // HUD diff cache
    this._lastHudJson = '';

    // Bound listeners
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onWindowBlur = this._handleWindowBlur.bind(this);
    this._loop = this._tickLoop.bind(this);

    // Seed initial attract fighters safely even before start()
    this._setupAttractFight();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  start() {
    if (this.running) return;
    this.running = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown, { passive: false });
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('blur', this._onWindowBlur);
    }

    this._setupAttractFight();
    this.state = STATES.TITLE;
    this._emitState(STATES.TITLE);
    this._emitHud(true);

    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this._loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('blur', this._onWindowBlur);
    }
    this.audio?.stopMusic?.();
  }

  getState() {
    return this.state;
  }

  goToSelect() {
    this.audio?.unlock?.();
    this.audio?.playMenuTick?.();
    this.audio?.stopMusic?.();
    this._clearInputs();
    this.bannerText = '';
    this.state = STATES.SELECT;
    this._emitState(STATES.SELECT);
  }

  setSelection({ mode, difficulty, p1Id, p2Id } = {}) {
    if (mode === MODES.CPU || mode === MODES.VERSUS) this.mode = mode;
    if (difficulty === DIFFICULTIES.EASY || difficulty === DIFFICULTIES.NORMAL || difficulty === DIFFICULTIES.HARD) {
      this.difficulty = difficulty;
    }
    if (p1Id) this.p1Id = getFighterById(p1Id).id;
    if (p2Id) this.p2Id = getFighterById(p2Id).id;
    this.audio?.unlock?.();
    this.audio?.playMenuTick?.();
  }

  startMatch(overrides = {}) {
    const { mode, difficulty, p1Id, p2Id, stageIndex } = overrides || {};
    if (mode === MODES.CPU || mode === MODES.VERSUS) this.mode = mode;
    if (difficulty === DIFFICULTIES.EASY || difficulty === DIFFICULTIES.NORMAL || difficulty === DIFFICULTIES.HARD) {
      this.difficulty = difficulty;
    }
    if (p1Id) this.p1Id = getFighterById(p1Id).id;

    this.audio?.unlock?.();
    this.audio?.playSelect?.();
    this._clearInputs();

    if (this.mode === MODES.CPU) {
      if (typeof stageIndex === 'number') {
        this.stageIndex = clamp(Math.floor(stageIndex), 0, STAGES.length - 1);
      } else {
        this.stageIndex = 0;
        // Build a 3-stage ladder ending with a fresh rival
        const pool = FIGHTERS.map((f) => f.id).filter((id) => id !== this.p1Id);
        this.arcadeOpponents = [
          p2Id && p2Id !== this.p1Id ? getFighterById(p2Id).id : pool[0],
          ...pool.filter((id) => id !== (p2Id && p2Id !== this.p1Id ? getFighterById(p2Id).id : pool[0])),
        ];
        while (this.arcadeOpponents.length < STAGES.length) {
          this.arcadeOpponents.push(pool[this.arcadeOpponents.length % pool.length]);
        }
      }
      this.p2Id = p2Id && typeof stageIndex === 'number'
        ? getFighterById(p2Id).id
        : (this.arcadeOpponents[this.stageIndex] || FIGHTERS[1].id);
    } else {
      if (p2Id) this.p2Id = getFighterById(p2Id).id;
      this.stageIndex = typeof stageIndex === 'number'
        ? clamp(Math.floor(stageIndex), 0, STAGES.length - 1)
        : Math.floor(Math.random() * STAGES.length);
    }

    this.round = 1;
    this.p1Wins = 0;
    this.p2Wins = 0;
    this.p1BestCombo = 0;
    this.p2BestCombo = 0;
    this.winner = null;
    this.isArcadeClear = false;

    this.audio?.startMusic?.(this.stageIndex);
    this._beginRound();
  }

  nextArcadeStage() {
    if (this.mode !== MODES.CPU) {
      this.startMatch();
      return;
    }
    const nextIdx = this.stageIndex + 1;
    if (nextIdx >= STAGES.length) {
      this.startMatch({ stageIndex: 0 });
      return;
    }
    const nextOpp = this.arcadeOpponents[nextIdx] || FIGHTERS[(nextIdx + 1) % FIGHTERS.length].id;
    this.startMatch({ stageIndex: nextIdx, p2Id: nextOpp });
  }

  togglePause() {
    if (
      this.state === STATES.FIGHTING ||
      this.state === STATES.ROUND_INTRO ||
      this.state === STATES.ROUND_OVER
    ) {
      this.previousStateBeforePause = this.state;
      this.state = STATES.PAUSED;
      this.audio?.stopMusic?.();
      this.audio?.playMenuTick?.();
      this._clearInputs();
      this._emitState(STATES.PAUSED);
    } else if (this.state === STATES.PAUSED) {
      this.state = this.previousStateBeforePause || STATES.FIGHTING;
      this.audio?.unlock?.();
      this.audio?.playMenuTick?.();
      this.audio?.startMusic?.(this.stageIndex);
      this.lastFrameTime = performance.now();
      this.accumulator = 0;
      this._emitState(this.state);
    }
  }

  returnToTitle() {
    this.audio?.stopMusic?.();
    this.audio?.playMenuTick?.();
    this._clearInputs();
    this._setupAttractFight();
    this.bannerText = '';
    this.state = STATES.TITLE;
    this._emitState(STATES.TITLE);
    this._emitHud(true);
  }

  setTouchInput(input = {}) {
    for (const k of ['left', 'right', 'up', 'down', 'punch', 'kick', 'special']) {
      if (typeof input[k] === 'boolean') {
        this.touch[k] = input[k];
      }
    }
    if (input.punch || input.kick || input.special || input.up) {
      this.audio?.unlock?.();
    }
  }

  // ---------------------------------------------------------------------------
  // Input handling
  // ---------------------------------------------------------------------------

  _handleKeyDown(e) {
    if (isEditableTarget(document.activeElement)) return;
    const code = e.code;

    if (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (
        !e.repeat &&
        (this.state === STATES.FIGHTING ||
          this.state === STATES.ROUND_INTRO ||
          this.state === STATES.ROUND_OVER ||
          this.state === STATES.PAUSED)
      ) {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (!this._heldCodes.has(code)) {
      this._justPressed.add(code);
    }
    this._heldCodes.add(code);
  }

  _handleKeyUp(e) {
    this._heldCodes.delete(e.code);
  }

  _handleWindowBlur() {
    this._clearInputs();
  }

  _clearInputs() {
    this._heldCodes.clear();
    this._justPressed.clear();
    for (const k of Object.keys(this.touch)) this.touch[k] = false;
    for (const k of Object.keys(this._prevTouch)) this._prevTouch[k] = false;
  }

  _readPlayer1Input() {
    const h = this._heldCodes;
    const jp = this._justPressed;
    const solo = this.mode === MODES.CPU;

    const left = h.has('KeyA') || (solo && h.has('ArrowLeft')) || this.touch.left;
    const right = h.has('KeyD') || (solo && h.has('ArrowRight')) || this.touch.right;
    const down = h.has('KeyS') || (solo && h.has('ArrowDown')) || this.touch.down;
    const upHeld = h.has('KeyW') || (solo && h.has('ArrowUp')) || this.touch.up;
    const upJust =
      jp.has('KeyW') ||
      (solo && jp.has('ArrowUp')) ||
      (this.touch.up && !this._prevTouch.up);

    const punch =
      jp.has('KeyF') ||
      (solo && (jp.has('KeyZ') || jp.has('KeyJ'))) ||
      (this.touch.punch && !this._prevTouch.punch);
    const kick =
      jp.has('KeyG') ||
      (solo && (jp.has('KeyX') || jp.has('KeyK'))) ||
      (this.touch.kick && !this._prevTouch.kick);
    const special =
      jp.has('KeyH') ||
      (solo && (jp.has('KeyC') || jp.has('KeyL'))) ||
      (this.touch.special && !this._prevTouch.special);

    this._prevTouch.up = this.touch.up;
    this._prevTouch.punch = this.touch.punch;
    this._prevTouch.kick = this.touch.kick;
    this._prevTouch.special = this.touch.special;

    return { left, right, up: upHeld, upJust, down, punch, kick, special };
  }

  _readPlayer2Input() {
    const h = this._heldCodes;
    const jp = this._justPressed;
    return {
      left: h.has('ArrowLeft'),
      right: h.has('ArrowRight'),
      up: h.has('ArrowUp'),
      upJust: jp.has('ArrowUp'),
      down: h.has('ArrowDown'),
      punch: jp.has('KeyJ') || jp.has('Numpad1'),
      kick: jp.has('KeyK') || jp.has('Numpad2'),
      special: jp.has('KeyL') || jp.has('Numpad3'),
    };
  }

  // ---------------------------------------------------------------------------
  // Loop & Notifications
  // ---------------------------------------------------------------------------

  _tickLoop(now) {
    if (!this.running) return;
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const frameDt = clamp(rawDt, 0, MAX_FRAME_DT);

    if (this.state !== STATES.PAUSED) {
      this.accumulator += frameDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < 5) {
        this._step(FIXED_DT);
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= 5) this.accumulator = 0;
    }

    this._render();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _emitState(state, extra = {}) {
    if (!this.onStateChange) return;
    const stage = STAGES[this.stageIndex] || STAGES[0];
    this.onStateChange(state, {
      mode: this.mode,
      difficulty: this.difficulty,
      stageIndex: this.stageIndex,
      stageName: stage.name,
      round: this.round,
      p1Id: this.p1Id,
      p2Id: this.p2Id,
      winner: this.winner,
      bannerText: this.bannerText,
      isArcadeClear: this.isArcadeClear,
      p1BestCombo: this.p1BestCombo,
      p2BestCombo: this.p2BestCombo,
      p1Wins: this.p1Wins,
      p2Wins: this.p2Wins,
      isLastArcadeStage: this.stageIndex >= STAGES.length - 1,
      ...extra,
    });
  }

  _emitHud(force = false) {
    if (!this.onHudUpdate || !this.f1 || !this.f2) return;
    const stage = STAGES[this.stageIndex] || STAGES[0];
    const d1 = getFighterById(this.f1.id);
    const d2 = getFighterById(this.f2.id);

    const payload = {
      timer: Math.max(0, Math.ceil(this.roundTimer)),
      round: this.round,
      stageName: stage.name,
      p1: {
        id: this.f1.id,
        name: d1.name,
        hp: Math.max(0, Math.round(this.f1.hp)),
        maxHp: this.f1.maxHp,
        ghostHp: Math.max(0, Math.round(this.f1.ghostHp)),
        meter: Math.round(this.f1.meter),
        wins: this.p1Wins,
        combo: this.f1.comboDisplay,
      },
      p2: {
        id: this.f2.id,
        name: d2.name,
        hp: Math.max(0, Math.round(this.f2.hp)),
        maxHp: this.f2.maxHp,
        ghostHp: Math.max(0, Math.round(this.f2.ghostHp)),
        meter: Math.round(this.f2.meter),
        wins: this.p2Wins,
        combo: this.f2.comboDisplay,
      },
    };

    const json = JSON.stringify(payload);
    if (!force && json === this._lastHudJson) return;
    this._lastHudJson = json;
    this.onHudUpdate(payload);
  }

  // ---------------------------------------------------------------------------
  // Setup & Round Lifecycle
  // ---------------------------------------------------------------------------

  _createFighterState(id, side, x) {
    const def = getFighterById(id);
    return {
      side,
      id: def.id,
      x,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing: side === 'p1' ? 1 : -1,
      grounded: true,
      crouching: false,
      blocking: false,
      hp: def.maxHp,
      maxHp: def.maxHp,
      ghostHp: def.maxHp,
      meter: 0,
      pose: 'idle',
      animTime: Math.random() * 2,
      move: null,
      moveFrame: 0,
      movePhase: null, // 'startup' | 'active' | 'recovery'
      moveHitsDone: 0,
      moveConnected: false,
      moveHitCooldown: 0,
      isSuper: false,
      specialCooldown: 0,
      hitstunFrames: 0,
      blockstunFrames: 0,
      knockdownTimer: 0,
      hitFlash: 0,
      superFlash: 0,
      comboCount: 0,
      comboDisplay: 0,
      comboDisplayTimer: 0,
      invulnFrames: 0,
      aiThinkTimer: 0.1 + Math.random() * 0.2,
      aiIntent: { left: false, right: false, down: false, upJust: false, punch: false, kick: false, special: false },
    };
  }

  _setupAttractFight() {
    this.stageIndex = Math.floor(Math.random() * STAGES.length);
    const id1 = FIGHTERS[0].id;
    const id2 = FIGHTERS[Math.floor(1 + Math.random() * (FIGHTERS.length - 1))].id;
    this.f1 = this._createFighterState(id1, 'p1', 190);
    this.f2 = this._createFighterState(id2, 'p2', 450);
    this.roundTimer = ROUND_TIME_SECONDS;
    this.projectiles = [];
    this.particles = [];
    this.afterimages = [];
    this.callouts = [];
    this.shockwaves = [];
    this.hitstopFrames = 0;
    this.shakeTimer = 0;
    this.flashTimer = 0;
    this.cameraX = 0;
  }

  _beginRound() {
    this.f1 = this._createFighterState(this.p1Id, 'p1', 180);
    this.f2 = this._createFighterState(this.p2Id, 'p2', 460);
    this.roundTimer = ROUND_TIME_SECONDS;
    this.projectiles = [];
    this.particles = [];
    this.afterimages = [];
    this.callouts = [];
    this.shockwaves = [];
    this.hitstopFrames = 0;
    this.shakeTimer = 0;
    this.flashTimer = 0;
    this.cameraX = 0;
    this.winner = null;

    this.state = STATES.ROUND_INTRO;
    this.phaseTimer = 1.75;
    this.bannerText = `ROUND ${this.round}`;
    this.audio?.playRoundStart?.();
    this._emitState(STATES.ROUND_INTRO);
    this._emitHud(true);
  }

  // ---------------------------------------------------------------------------
  // Fixed-timestep Simulation
  // ---------------------------------------------------------------------------

  _step(dt) {
    this.elapsed += dt;

    // Decay visual FX even during hitstop
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.flashTimer > 0) this.flashTimer = Math.max(0, this.flashTimer - dt);
    this._updateParticles(dt);
    this._updateCallouts(dt);
    this._updateAfterimages(dt);
    this._updateShockwaves(dt);

    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      this._justPressed.clear();
      return;
    }

    if (this.state === STATES.TITLE) {
      this._stepAttract(dt);
      this._justPressed.clear();
      return;
    }

    if (this.state === STATES.SELECT || this.state === STATES.MATCH_OVER) {
      if (this.f1) this.f1.animTime += dt;
      if (this.f2) this.f2.animTime += dt;
      this._justPressed.clear();
      return;
    }

    if (this.state === STATES.ROUND_INTRO) {
      this.f1.animTime += dt;
      this.f2.animTime += dt;
      const prevTimer = this.phaseTimer;
      this.phaseTimer -= dt;
      if (prevTimer > 0.65 && this.phaseTimer <= 0.65) {
        this.bannerText = 'FIGHT!';
        this.audio?.playFight?.();
        this._emitState(STATES.ROUND_INTRO);
      }
      if (this.phaseTimer <= 0) {
        this.state = STATES.FIGHTING;
        this.bannerText = '';
        this._emitState(STATES.FIGHTING);
      }
      this._justPressed.clear();
      return;
    }

    if (this.state === STATES.ROUND_OVER) {
      this._updateFighterVisuals(this.f1, dt);
      this._updateFighterVisuals(this.f2, dt);
      this._updateGhostHp(this.f1, dt);
      this._updateGhostHp(this.f2, dt);
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this._advanceAfterRound();
      }
      this._emitHud(false);
      this._justPressed.clear();
      return;
    }

    // FIGHTING
    this.roundTimer = Math.max(0, this.roundTimer - dt);

    const p1In = this._readPlayer1Input();
    const p2In = this.mode === MODES.VERSUS
      ? this._readPlayer2Input()
      : this._computeCpuInput(this.f2, this.f1, dt, this.difficulty);

    this._stepCombat(this.f1, this.f2, p1In, p2In, dt, false);

    if (this.roundTimer <= 0 && this.state === STATES.FIGHTING) {
      this._finishRound('time');
    }

    this._emitHud(false);
    this._justPressed.clear();
  }

  _stepAttract(dt) {
    const i1 = this._computeCpuInput(this.f1, this.f2, dt, DIFFICULTIES.HARD);
    const i2 = this._computeCpuInput(this.f2, this.f1, dt, DIFFICULTIES.NORMAL);
    this._stepCombat(this.f1, this.f2, i1, i2, dt, true);

    // Keep attract fight flowing endlessly
    if (this.f1.hp < 22 || this.f2.hp < 22) {
      this._setupAttractFight();
    }
  }

  _stepCombat(a, b, inA, inB, dt, silent = false) {
    this._updateFacing(a, b);
    this._updateFighter(a, b, inA, dt, silent);
    this._updateFighter(b, a, inB, dt, silent);
    this._resolvePushboxes(a, b);
    this._updateProjectiles(dt, silent);
    this._resolveMeleeHit(a, b, silent);
    this._resolveMeleeHit(b, a, silent);
    this._updateGhostHp(a, dt);
    this._updateGhostHp(b, dt);

    // Camera gently tracks fighters' midpoint
    const midX = (a.x + b.x) / 2;
    const targetCam = clamp((midX - GAME_WIDTH / 2) * 0.22, -48, 48);
    this.cameraX += (targetCam - this.cameraX) * Math.min(1, dt * 6);

    if (!silent && this.state === STATES.FIGHTING) {
      if (a.hp <= 0 || b.hp <= 0) {
        this._finishRound('ko');
      }
    }
  }

  _updateFacing(a, b) {
    if (a.grounded && !a.move && a.hitstunFrames <= 0 && a.knockdownTimer <= 0) {
      a.facing = b.x >= a.x ? 1 : -1;
    }
    if (b.grounded && !b.move && b.hitstunFrames <= 0 && b.knockdownTimer <= 0) {
      b.facing = a.x >= b.x ? 1 : -1;
    }
  }

  _updateFighterVisuals(f, dt) {
    f.animTime += dt;
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
    if (f.superFlash > 0) f.superFlash = Math.max(0, f.superFlash - dt);
    if (f.comboDisplayTimer > 0) {
      f.comboDisplayTimer -= dt;
      if (f.comboDisplayTimer <= 0) f.comboDisplay = 0;
    }
  }

  _updateGhostHp(f, dt) {
    if (f.ghostHp > f.hp) {
      f.ghostHp = Math.max(f.hp, f.ghostHp - 36 * dt);
    } else {
      f.ghostHp = f.hp;
    }
  }

  _updateFighter(f, opp, input, dt, silent) {
    const def = getFighterById(f.id);
    this._updateFighterVisuals(f, dt);

    if (f.specialCooldown > 0) f.specialCooldown = Math.max(0, f.specialCooldown - dt);
    if (f.invulnFrames > 0) f.invulnFrames--;
    if (f.moveHitCooldown > 0) f.moveHitCooldown--;

    // Holding back relative to opponent allows auto-guard on incoming attacks
    const holdingBack = (f.facing === 1 && input.left) || (f.facing === -1 && input.right);
    const holdingForward = (f.facing === 1 && input.right) || (f.facing === -1 && input.left);
    f.blocking = false;

    // Knockdown recovery state
    if (f.knockdownTimer > 0) {
      f.knockdownTimer -= dt;
      f.pose = f.hp <= 0 ? 'ko' : 'knockdown';
      f.vx *= Math.pow(0.08, dt);
      this._applyPhysics(f, dt, silent);
      if (f.knockdownTimer <= 0 && f.hp > 0) {
        f.invulnFrames = 14;
        f.pose = 'idle';
      }
      return;
    }

    // Hitstun / Blockstun states
    if (f.hitstunFrames > 0) {
      f.hitstunFrames--;
      f.move = null;
      f.movePhase = null;
      f.pose = 'hitstun';
      f.vx *= Math.pow(0.14, dt);
      this._applyPhysics(f, dt, silent);
      if (f.hitstunFrames <= 0) {
        opp.comboCount = 0;
      }
      return;
    }

    if (f.blockstunFrames > 0) {
      f.blockstunFrames--;
      f.blocking = true;
      f.pose = 'block';
      f.vx *= Math.pow(0.12, dt);
      this._applyPhysics(f, dt, silent);
      return;
    }

    // Active move state machine
    if (f.move) {
      const m = f.move;
      f.moveFrame++;

      if (f.moveFrame <= m.startup) {
        f.movePhase = 'startup';
      } else if (f.moveFrame <= m.startup + m.active) {
        f.movePhase = 'active';
        // Fire projectile on first active frame of wave special
        if (m.name === 'special_wave' && f.moveFrame === m.startup + 1) {
          this._spawnWaveProjectile(f, def, silent);
        }
        // Surge forward dash motion + afterimages
        if (m.name === 'special_surge') {
          f.vx = f.facing * (f.isSuper ? 420 : 340);
          if (f.moveFrame % 2 === 0) {
            this.afterimages.push({ x: f.x, y: f.y, facing: f.facing, id: f.id, color: def.colors.energy, life: 0.2 });
          }
        }
        // Vortex spinning lift + wind ring sparks
        if (m.name === 'special_vortex') {
          f.vx = f.facing * (f.isSuper ? 165 : 120);
          if (f.moveFrame === m.startup + 1) {
            f.vy = -215;
            f.grounded = false;
          }
          if (f.moveFrame % 3 === 0) {
            this._spawnParticles(f.x, f.y - 36, def.colors.energy, 4, 140);
          }
        }
        // Quake seismic slam shockwave
        if (m.name === 'special_quake' && f.moveFrame === m.startup + 1) {
          this._spawnQuakeWave(f, def, silent);
        }
      } else if (f.moveFrame <= m.startup + m.active + m.recovery) {
        f.movePhase = 'recovery';
        if (m.name === 'special_surge') f.vx *= 0.78;
      } else {
        f.move = null;
        f.movePhase = null;
        f.isSuper = false;
        f.moveHitsDone = 0;
        f.moveConnected = false;
      }

      // Allow normal-to-special cancel on hit!
      if (
        f.move &&
        f.moveConnected &&
        (m.name === 'punch' || m.name === 'crouchPunch' || m.name === 'kick') &&
        input.special &&
        f.specialCooldown <= 0
      ) {
        this._startSpecial(f, def, silent);
      }

      // Pose mapping for active move
      if (f.move) {
        if (f.move.name.startsWith('special_')) f.pose = 'special';
        else f.pose = f.move.name;
      }

      if (f.grounded && (!f.move || f.move.name !== 'special_surge')) {
        f.vx *= Math.pow(0.06, dt);
      }
      this._applyPhysics(f, dt, silent);
      return;
    }

    // Free movement / crouch / jump / block / attack initiation
    f.crouching = Boolean(f.grounded && input.down);

    if (f.grounded) {
      if (input.special && f.specialCooldown <= 0) {
        this._startSpecial(f, def, silent);
        return;
      }
      if (input.punch) {
        this._startMove(f, f.crouching ? MOVES.crouchPunch : MOVES.punch, silent);
        return;
      }
      if (input.kick) {
        this._startMove(f, f.crouching ? MOVES.sweep : MOVES.kick, silent);
        return;
      }
      if (input.upJust && !f.crouching) {
        f.vy = JUMP_VELOCITY;
        f.grounded = false;
        const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        f.vx = dir * def.speed * 1.12;
        f.pose = 'jump';
        this._spawnDust(f.x, GROUND_Y, 6);
        if (!silent) this.audio?.playJump?.();
        return;
      }

      if (holdingBack) {
        f.blocking = true;
      }

      if (f.crouching) {
        f.vx = 0;
        f.pose = 'crouch';
      } else if (input.left || input.right) {
        const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        f.vx = dir * def.speed * (holdingForward ? 1.0 : 0.84);
        f.pose = 'walk';
      } else {
        f.vx = 0;
        f.pose = 'idle';
      }
    } else {
      // Airborne attack
      if (input.punch || input.kick) {
        this._startMove(f, MOVES.airKick, silent);
        return;
      }
      f.pose = 'jump';
    }

    this._applyPhysics(f, dt, silent);
  }

  _startMove(f, move, silent) {
    f.move = move;
    f.moveFrame = 0;
    f.movePhase = 'startup';
    f.moveHitsDone = 0;
    f.moveConnected = false;
    f.moveHitCooldown = 0;
    f.isSuper = false;
    f.pose = move.name;
    if (!silent) {
      this.audio?.playWhiff?.(move.sound === 'heavy' || move.sound === 'special');
    }
  }

  _startSpecial(f, def, silent) {
    const moveKey = `special_${def.specialType}`;
    const move = MOVES[moveKey] || MOVES.special_wave;
    const isSuper = f.meter >= 100;
    if (isSuper) {
      f.meter = 0;
      f.superFlash = 0.6;
      this.flashTimer = 0.1;
      this.flashColor = def.colors.energy;
      this._spawnCallout(f.x, f.y - 96, 'SUPER!', def.colors.energy);
    }
    f.specialCooldown = isSuper ? move.cooldown * 0.65 : move.cooldown;
    this._startMove(f, move, silent);
    f.isSuper = isSuper;
    f.pose = 'special';
    if (!silent) this.audio?.playSpecial?.(def.specialType);
  }

  _applyPhysics(f, dt, silent) {
    f.x += f.vx * dt;
    f.x = clamp(f.x, STAGE_MARGIN, GAME_WIDTH - STAGE_MARGIN);

    if (!f.grounded) {
      f.vy += GRAVITY * dt;
      f.y += f.vy * dt;
      if (f.y >= GROUND_Y) {
        f.y = GROUND_Y;
        f.vy = 0;
        f.grounded = true;
        // Cancel airKick on landing
        if (f.move && f.move.name === 'airKick') {
          f.move = null;
          f.movePhase = null;
        }
        this._spawnDust(f.x, GROUND_Y, 7);
        if (!silent) this.audio?.playLand?.();
      }
    }
  }

  _resolvePushboxes(a, b) {
    // Allow clean jumping over opponent
    if (Math.abs(a.y - b.y) > 48) return;
    const dx = b.x - a.x;
    const minDist = PUSHBOX_HALF_W * 2;
    const dist = Math.abs(dx);
    if (dist < minDist) {
      const overlap = (minDist - dist) / 2;
      const dir = dx >= 0 ? 1 : -1;
      a.x -= dir * overlap;
      b.x += dir * overlap;
      a.x = clamp(a.x, STAGE_MARGIN, GAME_WIDTH - STAGE_MARGIN);
      b.x = clamp(b.x, STAGE_MARGIN, GAME_WIDTH - STAGE_MARGIN);
    }
  }

  _spawnWaveProjectile(f, def, silent) {
    const superBoost = f.isSuper;
    const x = f.x + f.facing * 32;
    const y = f.y - 44;
    this.projectiles.push({
      owner: f.side,
      x,
      y,
      vx: f.facing * (superBoost ? 390 : 295),
      facing: f.facing,
      w: superBoost ? 34 : 24,
      h: superBoost ? 28 : 20,
      damage: MOVES.special_wave.damage * def.power * (superBoost ? 1.48 : 1.0),
      chip: superBoost ? 6 : MOVES.special_wave.chip,
      isSuper: superBoost,
      color: def.colors.energy,
      core: def.colors.energyCore,
      life: 2.2,
    });
    this._spawnParticles(x, y, def.colors.energy, superBoost ? 14 : 8, 160);
    if (!silent && superBoost) this._triggerShake(4, 0.14);
  }

  _spawnQuakeWave(f, def, silent) {
    const superBoost = f.isSuper;
    this.shockwaves.push({
      x: f.x + f.facing * 38,
      y: GROUND_Y,
      maxRadius: superBoost ? 145 : 102,
      radius: 12,
      color: def.colors.energy,
      core: def.colors.energyCore,
      life: 0.36,
      maxLife: 0.36,
    });
    this._spawnDust(f.x + f.facing * 30, GROUND_Y, superBoost ? 16 : 11);
    this._triggerShake(superBoost ? 9 : 6, 0.25);
    if (!silent) this.audio?.playKnockdown?.();
  }

  // ---------------------------------------------------------------------------
  // Hitboxes, Projectiles & Combat Resolution
  // ---------------------------------------------------------------------------

  _getHurtbox(f) {
    const h = f.crouching ? FIGHTER_HURT_H_CROUCH : FIGHTER_HURT_H_STAND;
    return {
      x: f.x - 18,
      y: f.y - h,
      w: 36,
      h,
    };
  }

  _getHitbox(f) {
    if (!f.move || f.movePhase !== 'active' || f.move.range <= 0) return null;
    const m = f.move;
    const range = m.range * (f.isSuper ? 1.18 : 1.0);
    const x = f.facing === 1 ? f.x + 4 : f.x - 4 - range;
    return {
      x,
      y: f.y + m.offsetY - m.height / 2,
      w: range,
      h: m.height,
    };
  }

  _resolveMeleeHit(attacker, defender, silent) {
    if (!attacker.move || attacker.movePhase !== 'active') return;
    if (defender.invulnFrames > 0 || defender.knockdownTimer > 0) return;

    const m = attacker.move;
    const maxHits = m.name === 'special_vortex' ? (attacker.isSuper ? 3 : 2) : 1;
    if (attacker.moveHitsDone >= maxHits) return;
    if (attacker.moveHitCooldown > 0) return;

    const hitbox = this._getHitbox(attacker);
    if (!hitbox) return;
    const hurtbox = this._getHurtbox(defender);
    if (!rectsOverlap(hitbox, hurtbox)) return;

    attacker.moveHitsDone++;
    attacker.moveConnected = true;
    attacker.moveHitCooldown = maxHits > 1 ? 6 : 99;

    const defA = getFighterById(attacker.id);
    const superMult = attacker.isSuper ? 1.42 : 1.0;
    const rawDamage = m.damage * defA.power * superMult;
    const ix = clamp((attacker.x + defender.x) / 2, STAGE_MARGIN, GAME_WIDTH - STAGE_MARGIN);
    const iy = hitbox.y + hitbox.h / 2;

    this._applyStrike(attacker, defender, {
      damage: rawDamage,
      chip: m.chip * (attacker.isSuper ? 1.4 : 1.0),
      hitstun: m.hitstun,
      blockstun: m.blockstun,
      knockback: m.knockback * (attacker.isSuper ? 1.25 : 1.0),
      hitType: m.hitType,
      knockdown: m.knockdown,
      meterGain: m.meterGain,
      hitstop: m.hitstop + (attacker.isSuper ? 2 : 0),
      sound: attacker.isSuper ? 'special' : m.sound,
      isSweep: m.name === 'sweep',
      ix,
      iy,
      silent,
    });
  }

  _updateProjectiles(dt, silent) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.life -= dt;

      if (Math.random() < 0.55) {
        this._spawnParticles(p.x - p.facing * 8, p.y, p.color, 1, 45);
      }

      const attacker = p.owner === 'p1' ? this.f1 : this.f2;
      const defender = p.owner === 'p1' ? this.f2 : this.f1;
      const box = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h };
      const hurt = this._getHurtbox(defender);

      let remove = p.life <= 0 || p.x < -40 || p.x > GAME_WIDTH + 40;
      if (!remove && defender.invulnFrames <= 0 && defender.knockdownTimer <= 0 && rectsOverlap(box, hurt)) {
        remove = true;
        this._applyStrike(attacker, defender, {
          damage: p.damage,
          chip: p.chip,
          hitstun: 20,
          blockstun: 13,
          knockback: p.isSuper ? 235 : 175,
          hitType: 'mid',
          knockdown: p.isSuper,
          meterGain: 12,
          hitstop: p.isSuper ? 7 : 5,
          sound: 'special',
          isSweep: false,
          ix: p.x,
          iy: p.y,
          silent,
        });
      }

      if (remove) {
        this._spawnParticles(p.x, p.y, p.color, 8, 120);
        this.projectiles.splice(i, 1);
      }
    }
  }

  _applyStrike(attacker, defender, strike) {
    const defD = getFighterById(defender.id);
    const canBlock =
      defender.grounded &&
      defender.blocking &&
      !defender.move &&
      (strike.hitType !== 'low' || defender.crouching);

    const pushDir = attacker.x <= defender.x ? 1 : -1;

    if (canBlock) {
      const chip = Math.max(1, Math.round(strike.chip / defD.defense));
      defender.hp = Math.max(1, defender.hp - chip); // chip never KOs
      defender.blockstunFrames = strike.blockstun;
      defender.vx = pushDir * strike.knockback * 0.65;
      attacker.meter = Math.min(100, attacker.meter + strike.meterGain * 0.55);
      defender.meter = Math.min(100, defender.meter + strike.meterGain * 0.45);
      this.hitstopFrames = Math.max(this.hitstopFrames, Math.max(2, strike.hitstop - 1));
      this._spawnParticles(strike.ix, strike.iy, PALETTE.cyan, 8, 150);
      this._spawnCallout(defender.x, defender.y - 86, 'GARDE', PALETTE.cyan);
      if (!strike.silent) this.audio?.playBlock?.();
      return;
    }

    // Counter hit bonus if defender was in attack startup!
    const isCounter = Boolean(defender.move && defender.movePhase === 'startup');
    const counterMult = isCounter ? 1.2 : 1.0;

    attacker.comboCount++;
    attacker.comboDisplay = attacker.comboCount;
    attacker.comboDisplayTimer = 1.45;
    if (attacker.side === 'p1') this.p1BestCombo = Math.max(this.p1BestCombo, attacker.comboCount);
    else this.p2BestCombo = Math.max(this.p2BestCombo, attacker.comboCount);

    const scale = COMBO_SCALING[Math.min(attacker.comboCount - 1, COMBO_SCALING.length - 1)];
    const finalDmg = Math.max(2, Math.round((strike.damage * counterMult * scale) / defD.defense));

    defender.hp = Math.max(0, defender.hp - finalDmg);
    defender.hitFlash = 0.09;
    defender.vx = pushDir * strike.knockback;
    attacker.meter = Math.min(100, attacker.meter + strike.meterGain);
    defender.meter = Math.min(100, defender.meter + strike.meterGain * 0.65);

    this.hitstopFrames = Math.max(this.hitstopFrames, strike.hitstop);
    const sparkColor = strike.sound === 'special' ? getFighterById(attacker.id).colors.energy : PALETTE.amber;
    this._spawnParticles(strike.ix, strike.iy, sparkColor, strike.sound === 'light' ? 8 : 14, strike.sound === 'light' ? 140 : 210);
    this._spawnParticles(strike.ix, strike.iy, PALETTE.white, 4, 110);

    if (strike.sound === 'heavy' || strike.sound === 'special') {
      this._triggerShake(strike.sound === 'special' ? 6 : 3.5, strike.sound === 'special' ? 0.18 : 0.1);
    }
    if (isCounter) {
      this._spawnCallout(strike.ix, strike.iy - 22, 'CONTRE!', PALETTE.amber);
    } else if (strike.isSweep) {
      this._spawnCallout(strike.ix, strike.iy - 16, 'BALAYAGE!', PALETTE.coral);
    }

    if (strike.knockdown || defender.hp <= 0) {
      defender.move = null;
      defender.movePhase = null;
      defender.knockdownTimer = defender.hp <= 0 ? 1.8 : 0.65;
      defender.vy = -150;
      defender.grounded = false;
      defender.pose = defender.hp <= 0 ? 'ko' : 'knockdown';
      this._spawnDust(defender.x, GROUND_Y, 10);
      if (!strike.silent) {
        this.audio?.playHit?.(strike.sound);
        this.audio?.playScream?.();
        if (defender.hp > 0) this.audio?.playKnockdown?.();
      }
    } else {
      defender.hitstunFrames = strike.hitstun;
      if (!strike.silent) {
        this.audio?.playHit?.(strike.sound);
        this.audio?.playGrunt?.();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Round End & Arcade Progression
  // ---------------------------------------------------------------------------

  _finishRound(reason) {
    this.state = STATES.ROUND_OVER;
    this.phaseTimer = 2.05;
    this.projectiles = [];

    if (reason === 'ko') {
      this.hitstopFrames = 14;
      this._triggerShake(10, 0.38);
      this.flashTimer = 0.22;
      this.flashColor = PALETTE.cream;
      this.audio?.playKO?.();

      if (this.f1.hp <= 0 && this.f2.hp <= 0) {
        this.bannerText = 'DOUBLE K.O.!';
        this.winner = 'draw';
      } else if (this.f2.hp <= 0) {
        this.p1Wins++;
        this.bannerText = 'K.O.!';
        this.winner = 'p1';
        this.f1.pose = 'victory';
      } else {
        this.p2Wins++;
        this.bannerText = 'K.O.!';
        this.winner = 'p2';
        this.f2.pose = 'victory';
      }
    } else {
      this.bannerText = 'TIME OVER';
      const r1 = this.f1.hp / this.f1.maxHp;
      const r2 = this.f2.hp / this.f2.maxHp;
      if (Math.abs(r1 - r2) < 0.01) {
        this.winner = 'draw';
      } else if (r1 > r2) {
        this.p1Wins++;
        this.winner = 'p1';
        this.f1.pose = 'victory';
      } else {
        this.p2Wins++;
        this.winner = 'p2';
        this.f2.pose = 'victory';
      }
      this.audio?.playRoundStart?.();
    }

    this._emitState(STATES.ROUND_OVER);
    this._emitHud(true);
  }

  _advanceAfterRound() {
    if (this.p1Wins >= ROUNDS_TO_WIN || this.p2Wins >= ROUNDS_TO_WIN) {
      this.state = STATES.MATCH_OVER;
      this.audio?.stopMusic?.();
      this.winner = this.p1Wins > this.p2Wins ? 'p1' : 'p2';
      const p1Won = this.winner === 'p1';
      this.isArcadeClear = this.mode === MODES.CPU && p1Won && this.stageIndex >= STAGES.length - 1;
      this.bannerText = this.isArcadeClear
        ? 'CHAMPION !'
        : p1Won
        ? 'VICTOIRE'
        : 'DÉFAITE';

      if (p1Won) this.audio?.playVictory?.();
      else this.audio?.playDefeat?.();

      this._emitState(STATES.MATCH_OVER);
      this._emitHud(true);
    } else {
      this.round++;
      this._beginRound();
    }
  }

  // ---------------------------------------------------------------------------
  // CPU AI
  // ---------------------------------------------------------------------------

  _computeCpuInput(cpu, opp, dt, difficulty) {
    const tuning = DIFFICULTY_TUNING[difficulty] || DIFFICULTY_TUNING[DIFFICULTIES.NORMAL];
    const dist = Math.abs(opp.x - cpu.x);
    const towardRight = opp.x > cpu.x;
    const backLeft = cpu.facing === 1;
    const holdBack = backLeft ? { left: true, right: false } : { left: false, right: true };
    const holdFwd = backLeft ? { left: false, right: true } : { left: true, right: false };

    // Fast reactive block when opponent attacks close or fires projectile
    const incomingProj = this.projectiles.some(
      (p) => p.owner !== cpu.side && Math.abs(p.x - cpu.x) < 110 && Math.sign(p.vx) === -cpu.facing
    );
    const oppThreat = Boolean(opp.move && opp.movePhase !== 'recovery' && dist < 92);

    cpu.aiThinkTimer -= dt;
    if (cpu.aiThinkTimer <= 0) {
      cpu.aiThinkTimer = tuning.thinkInterval * (0.75 + Math.random() * 0.5);
      const intent = {
        left: false,
        right: false,
        down: false,
        upJust: false,
        punch: false,
        kick: false,
        special: false,
      };

      if ((oppThreat || incomingProj) && Math.random() < tuning.blockChance) {
        intent.left = holdBack.left;
        intent.right = holdBack.right;
        intent.down = Boolean(opp.move && opp.move.hitType === 'low');
      } else if (dist > 155) {
        if (Math.random() < tuning.specialChance * 0.9 && cpu.specialCooldown <= 0) {
          intent.special = true;
        } else if (Math.random() < tuning.jumpChance) {
          intent.upJust = true;
          intent.left = holdFwd.left;
          intent.right = holdFwd.right;
        } else {
          intent.left = holdFwd.left;
          intent.right = holdFwd.right;
        }
      } else if (dist > 72) {
        if (opp.move && opp.movePhase === 'recovery' && Math.random() < tuning.whiffPunishChance) {
          intent.kick = true;
        } else if (Math.random() < tuning.specialChance && cpu.specialCooldown <= 0) {
          intent.special = true;
        } else if (Math.random() < 0.65) {
          intent.left = towardRight ? false : true;
          intent.right = towardRight ? true : false;
        } else {
          intent.kick = Math.random() < tuning.attackChance;
        }
      } else {
        // Close quarters mixup
        const r = Math.random();
        if (r < tuning.attackChance * 0.45) {
          intent.punch = true;
        } else if (r < tuning.attackChance * 0.72) {
          intent.kick = true;
        } else if (r < tuning.attackChance * 0.88) {
          intent.down = true;
          intent.kick = true; // sweep!
        } else if (cpu.specialCooldown <= 0 && r < tuning.attackChance + tuning.specialChance * 0.5) {
          intent.special = true;
        } else {
          intent.left = holdBack.left;
          intent.right = holdBack.right;
        }
      }

      cpu.aiIntent = intent;
    }

    const out = { ...cpu.aiIntent };
    // One-shot trigger consumption so AI doesn't spam identical presses every frame
    cpu.aiIntent.punch = false;
    cpu.aiIntent.kick = false;
    cpu.aiIntent.special = false;
    cpu.aiIntent.upJust = false;
    return out;
  }

  // ---------------------------------------------------------------------------
  // FX Helpers
  // ---------------------------------------------------------------------------

  _triggerShake(strength, duration) {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  _spawnParticles(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.3 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 25,
        color,
        size: Math.random() < 0.35 ? 4 : 2,
        life: 0.18 + Math.random() * 0.24,
        maxLife: 0.42,
      });
    }
  }

  _spawnDust(x, y, count) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 28,
        y: y - Math.random() * 5,
        vx: (Math.random() - 0.5) * 110,
        vy: -25 - Math.random() * 55,
        color: PALETTE.creamDim,
        size: Math.random() < 0.5 ? 4 : 3,
        life: 0.25 + Math.random() * 0.22,
        maxLife: 0.47,
      });
    }
  }

  _spawnCallout(x, y, text, color) {
    this.callouts.push({
      x: clamp(x, 60, GAME_WIDTH - 60),
      y,
      text,
      color,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
  }

  _updateAfterimages(dt) {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      const t = 1 - sw.life / sw.maxLife;
      sw.radius = 12 + (sw.maxRadius - 12) * t;
      if (sw.life <= 0) this.shockwaves.splice(i, 1);
    }
  }

  _updateCallouts(dt) {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.y -= 28 * dt;
      c.life -= dt;
      if (c.life <= 0) this.callouts.splice(i, 1);
    }
  }

  // ---------------------------------------------------------------------------
  // Rendering — 3 crisp CPS-1 pixel stages + fighters + FX
  // ---------------------------------------------------------------------------

  _render() {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();

    if (this.shakeTimer > 0) {
      const amt = this.shakeStrength * clamp(this.shakeTimer / 0.25, 0.25, 1);
      ctx.translate(
        Math.round((Math.random() - 0.5) * amt * 2),
        Math.round((Math.random() - 0.5) * amt * 2)
      );
    }

    const stage = STAGES[this.stageIndex] || STAGES[0];
    this._renderStage(ctx, stage);

    ctx.save();
    ctx.translate(Math.round(-this.cameraX * 0.55), 0);

    // Afterimages
    for (const img of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = clamp(img.life * 2.2, 0, 0.36);
      ctx.fillStyle = img.color;
      ctx.fillRect(Math.round(img.x - 16), Math.round(img.y - 76), 32, 74);
      ctx.restore();
    }

    // Fighters
    if (this.f1 && this.f2) {
      drawFighter(ctx, this.f1, getFighterById(this.f1.id), this.stageIndex);
      drawFighter(ctx, this.f2, getFighterById(this.f2.id), this.stageIndex);
    }

    // Seismic shockwaves
    for (const sw of this.shockwaves) {
      const alpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sw.color;
      ctx.fillRect(Math.round(sw.x - sw.radius), Math.round(sw.y - 12), Math.round(sw.radius * 2), 6);
      ctx.fillStyle = sw.core;
      ctx.fillRect(Math.round(sw.x - sw.radius * 0.65), Math.round(sw.y - 20), Math.round(sw.radius * 1.3), 6);
      ctx.fillRect(Math.round(sw.x - sw.radius - 4), Math.round(sw.y - 28 * alpha), 6, Math.round(28 * alpha));
      ctx.fillRect(Math.round(sw.x + sw.radius - 2), Math.round(sw.y - 28 * alpha), 6, Math.round(28 * alpha));
      ctx.restore();
    }

    // Energy projectiles
    for (const p of this.projectiles) {
      const pulse = Math.round(Math.sin(this.elapsed * 32) * 2);
      const w = p.w + pulse;
      const h = p.h;
      const x = Math.round(p.x - w / 2);
      const y = Math.round(p.y - h / 2);
      ctx.fillStyle = p.color;
      ctx.fillRect(x, y, w, h);
      ctx.fillRect(x - p.facing * 12, y + 4, 14, h - 8);
      ctx.fillStyle = p.core;
      ctx.fillRect(x + 4, y + 4, Math.max(4, w - 8), Math.max(4, h - 8));
    }

    // Particles
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - pt.size / 2), Math.round(pt.y - pt.size / 2), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Combat callouts
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px "Press Start 2P", "Space Mono", monospace';
    for (const c of this.callouts) {
      ctx.globalAlpha = clamp(c.life / (c.maxLife * 0.6), 0, 1);
      ctx.fillStyle = PALETTE.bgDeep;
      ctx.fillText(c.text, Math.round(c.x) + 1, Math.round(c.y) + 1);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, Math.round(c.x), Math.round(c.y));
    }
    ctx.restore();

    ctx.restore();

    // Screen flash
    if (this.flashTimer > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.flashTimer * 1.6, 0, 0.25);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(-10, -10, GAME_WIDTH + 20, GAME_HEIGHT + 20);
      ctx.restore();
    }

    ctx.restore();

    // Gentle warm CRT glass vignette
    const grad = ctx.createRadialGradient(
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH * 0.34,
      GAME_WIDTH / 2,
      GAME_HEIGHT / 2,
      GAME_WIDTH * 0.72
    );
    grad.addColorStop(0, 'rgba(16, 19, 25, 0)');
    grad.addColorStop(1, 'rgba(8, 10, 14, 0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  }

  _renderStage(ctx, stage) {
    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, stage.skyTop);
    sky.addColorStop(1, stage.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, GAME_WIDTH, GROUND_Y);

    const par = Math.round(-this.cameraX);

    if (stage.id === 'harbor') {
      // Full warm moon
      ctx.fillStyle = '#f5e7bf';
      ctx.fillRect(490 + Math.round(par * 0.15), 42, 46, 46);
      ctx.fillStyle = '#fffdf4';
      ctx.fillRect(498 + Math.round(par * 0.15), 50, 30, 30);

      // Distant port cranes & warehouses
      ctx.fillStyle = '#141d28';
      ctx.fillRect(40 + Math.round(par * 0.25), 146, 120, 90);
      ctx.fillRect(210 + Math.round(par * 0.25), 160, 150, 76);
      ctx.fillRect(420 + Math.round(par * 0.25), 130, 95, 106);
      // Crane silhouette
      ctx.fillStyle = '#1e2c3b';
      ctx.fillRect(118 + Math.round(par * 0.3), 72, 10, 150);
      ctx.fillRect(72 + Math.round(par * 0.3), 72, 118, 6);
      ctx.fillRect(390 + Math.round(par * 0.3), 86, 10, 140);
      ctx.fillRect(360 + Math.round(par * 0.3), 86, 120, 6);
      // Warm warehouse windows
      ctx.fillStyle = PALETTE.amber;
      for (let x = 56; x < 146; x += 24) {
        ctx.fillRect(x + Math.round(par * 0.25), 168, 10, 8);
      }
      for (let x = 228; x < 340; x += 28) {
        ctx.fillRect(x + Math.round(par * 0.25), 182, 12, 8);
      }

      // Harbor water + animated moon ripples
      ctx.fillStyle = '#102030';
      ctx.fillRect(0, 224, GAME_WIDTH, GROUND_Y - 224);
      ctx.fillStyle = '#1f3952';
      for (let i = 0; i < 6; i++) {
        const y = 232 + i * 10;
        const shift = Math.round(Math.sin(this.elapsed * 2 + i) * 8);
        ctx.fillRect(shift, y, GAME_WIDTH, 2);
      }
      ctx.fillStyle = '#d9c48c';
      for (let i = 0; i < 5; i++) {
        const y = 230 + i * 11;
        const w = 38 - i * 4;
        const sx = Math.round(Math.sin(this.elapsed * 3.1 + i * 1.4) * 5);
        ctx.fillRect(496 + Math.round(par * 0.15) + sx, y, w, 3);
      }

      // Pier deck
      ctx.fillStyle = '#2e343d';
      ctx.fillRect(0, 276, GAME_WIDTH, GAME_HEIGHT - 276);
      ctx.fillStyle = '#404854';
      ctx.fillRect(0, 276, GAME_WIDTH, 4);
      ctx.fillStyle = '#1d2229';
      for (let x = -40; x < GAME_WIDTH + 60; x += 48) {
        ctx.fillRect(x + Math.round(par * 0.55), 280, 3, GAME_HEIGHT - 280);
      }
      // Harbor lamps
      for (const lx of [84, 320, 556]) {
        const pxX = lx + Math.round(par * 0.45);
        ctx.fillStyle = '#191d24';
        ctx.fillRect(pxX, 178, 6, 102);
        ctx.fillStyle = PALETTE.amber;
        ctx.fillRect(pxX - 6, 172, 18, 8);
        ctx.fillStyle = 'rgba(255, 184, 51, 0.16)';
        ctx.fillRect(pxX - 24, 180, 54, 100);
      }
    } else if (stage.id === 'rooftop') {
      // Low setting sun (warm amber/cream, zero purple)
      ctx.fillStyle = '#ffb833';
      ctx.fillRect(256 + Math.round(par * 0.1), 132, 128, 70);
      ctx.fillStyle = '#ffe29c';
      ctx.fillRect(272 + Math.round(par * 0.1), 144, 96, 48);

      // Far skyline silhouette
      ctx.fillStyle = '#331d19';
      const towers = [
        [20, 148, 56], [84, 120, 48], [140, 166, 62], [218, 134, 44],
        [378, 140, 52], [440, 110, 62], [516, 152, 54], [580, 128, 60],
      ];
      for (const [tx, ty, tw] of towers) {
        const x = tx + Math.round(par * 0.22);
        ctx.fillRect(x, ty, tw, GROUND_Y - ty);
        ctx.fillStyle = PALETTE.amber;
        for (let wy = ty + 14; wy < 252; wy += 18) {
          for (let wx = x + 8; wx < x + tw - 12; wx += 14) {
            if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 6, 8);
          }
        }
        ctx.fillStyle = '#331d19';
      }

      // Guardrail & AC units
      ctx.fillStyle = '#242933';
      ctx.fillRect(0, 238, GAME_WIDTH, 4);
      ctx.fillRect(0, 256, GAME_WIDTH, 4);
      for (let x = -20; x < GAME_WIDTH + 60; x += 40) {
        ctx.fillRect(x + Math.round(par * 0.4), 236, 4, 44);
      }
      // Concrete roof floor
      ctx.fillStyle = '#333942';
      ctx.fillRect(0, 276, GAME_WIDTH, GAME_HEIGHT - 276);
      ctx.fillStyle = '#48505c';
      ctx.fillRect(0, 276, GAME_WIDTH, 4);
      ctx.fillStyle = '#22262e';
      for (let x = -40; x < GAME_WIDTH + 60; x += 64) {
        ctx.fillRect(x + Math.round(par * 0.55), 280, 2, GAME_HEIGHT - 280);
      }
      // Hazard edge stripes
      ctx.fillStyle = PALETTE.amberDim;
      for (let x = -20; x < GAME_WIDTH + 40; x += 36) {
        ctx.fillRect(x + Math.round(par * 0.55), 278, 16, 4);
      }
    } else {
      // Dojo Lanterne — cedar architecture & shoji screens
      ctx.fillStyle = '#2d1c13';
      ctx.fillRect(0, 0, GAME_WIDTH, 70);
      ctx.fillStyle = PALETTE.coralDim;
      ctx.fillRect(0, 62, GAME_WIDTH, 8);

      // Shoji sliding wall with warm lantern glow
      ctx.fillStyle = '#d9b57e';
      ctx.fillRect(48 + Math.round(par * 0.25), 96, GAME_WIDTH - 96, 174);
      ctx.fillStyle = '#f2d9a6';
      ctx.fillRect(96 + Math.round(par * 0.25), 116, GAME_WIDTH - 192, 134);
      // Wood lattice
      ctx.fillStyle = '#3d2518';
      for (let x = 48; x <= GAME_WIDTH - 48; x += 54) {
        ctx.fillRect(x + Math.round(par * 0.25), 96, 5, 174);
      }
      for (let y = 96; y <= 270; y += 34) {
        ctx.fillRect(48 + Math.round(par * 0.25), y, GAME_WIDTH - 96, 4);
      }

      // Red lacquered pillars
      ctx.fillStyle = '#7d261f';
      ctx.fillRect(36 + Math.round(par * 0.3), 68, 22, 208);
      ctx.fillRect(GAME_WIDTH - 58 + Math.round(par * 0.3), 68, 22, 208);

      // Gently swaying hanging paper lanterns
      for (let i = 0; i < 4; i++) {
        const sway = Math.round(Math.sin(this.elapsed * 2 + i * 1.3) * 3);
        const lx = 118 + i * 134 + Math.round(par * 0.38) + sway;
        ctx.fillStyle = '#1b1410';
        ctx.fillRect(lx + 11, 70, 2, 16);
        ctx.fillStyle = PALETTE.coral;
        ctx.fillRect(lx, 86, 24, 30);
        ctx.fillStyle = PALETTE.amber;
        ctx.fillRect(lx + 5, 92, 14, 18);
        ctx.fillStyle = '#1b1410';
        ctx.fillRect(lx + 4, 84, 16, 3);
        ctx.fillRect(lx + 4, 115, 16, 3);
      }

      // Polished cedar floorboards
      ctx.fillStyle = '#5c3b24';
      ctx.fillRect(0, 276, GAME_WIDTH, GAME_HEIGHT - 276);
      ctx.fillStyle = '#7c5132';
      ctx.fillRect(0, 276, GAME_WIDTH, 4);
      ctx.fillStyle = '#3b2415';
      for (let y = 294; y < GAME_HEIGHT; y += 18) {
        ctx.fillRect(0, y, GAME_WIDTH, 2);
      }
      for (let x = -40; x < GAME_WIDTH + 60; x += 56) {
        ctx.fillRect(x + Math.round(par * 0.55), 278, 2, GAME_HEIGHT - 278);
      }
    }

    // Crisp ground baseline shadow
    ctx.fillStyle = 'rgba(10, 12, 16, 0.38)';
    ctx.fillRect(0, GROUND_Y + 4, GAME_WIDTH, 6);
  }
}
