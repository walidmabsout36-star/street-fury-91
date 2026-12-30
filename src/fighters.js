// STREET FURY '91 — Crisp procedural pixel-art articulated fighter & portrait renderer.
// 1991 CPS-1 / Neo Geo aesthetic: integer-snapped pixel rects, zero blurry blobs, zero purple/violet.

import { getFighterById, GROUND_Y, PALETTE } from './constants.js';

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawLimb(ctx, x0, y0, x1, y1, thickness, color, shadeColor = null) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
  const half = thickness / 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.round(x0 + dx * t - half);
    const cy = Math.round(y0 + dy * t - half);
    if (shadeColor) {
      ctx.fillStyle = shadeColor;
      ctx.fillRect(cx, cy, Math.round(thickness), Math.round(thickness));
      ctx.fillStyle = color;
      ctx.fillRect(cx, cy, Math.max(1, Math.round(thickness - 1)), Math.max(1, Math.round(thickness - 2)));
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(cx, cy, Math.round(thickness), Math.round(thickness));
    }
  }
}

function drawHead(ctx, def, cx, cy, flash, elapsed = 0, facing = 1, expression = 'neutral') {
  const c = def.colors;
  const skin = flash ? PALETTE.white : c.skin;
  const skinShade = flash ? PALETTE.white : c.skinShade;
  const hair = flash ? PALETTE.white : c.hair;
  const accent = flash ? PALETTE.white : c.accent;
  const accentBright = flash ? PALETTE.white : c.accentBright;
  const eyeColor = flash ? PALETTE.white : '#101319';
  const browColor = flash ? PALETTE.white : c.hair;

  const isIron = def.id === 'iron';
  const w = isIron ? 18 : 16;
  const h = isIron ? 18 : 16;
  const left = Math.round(cx - w / 2);
  const top = Math.round(cy - h / 2);

  // Face base + slight jaw shadow
  px(ctx, left, top, w, h, skin);
  px(ctx, left, top + h - 4, w, 4, skinShade);
  px(ctx, left, top, 3, h - 2, skinShade);

  // Ear hint on back side
  px(ctx, left - 2, top + 6, 3, 5, skinShade);

  // Eye & brow expression (facing right in local space)
  if (expression === 'hit' || expression === 'ko') {
    px(ctx, left + 8, top + 7, 5, 2, eyeColor);
    px(ctx, left + 9, top + 11, 5, 2, '#2d1c16');
  } else {
    px(ctx, left + 8, top + 5, 6, 2, browColor);
    px(ctx, left + 10, top + 7, 3, 2, eyeColor);
    px(ctx, left + 12, top + 7, 1, 1, PALETTE.white);
    if (expression === 'attack' || expression === 'victory') {
      px(ctx, left + 9, top + 12, 5, 3, '#2d1c16');
      px(ctx, left + 10, top + 12, 3, 1, PALETTE.cream);
    } else {
      px(ctx, left + 9, top + 12, 4, 2, skinShade);
    }
  }

  // Signature hair & headgear
  if (def.id === 'ryuji') {
    // Spiky dark karate hair
    px(ctx, left - 2, top - 4, w + 4, 6, hair);
    px(ctx, left + 2, top - 7, 6, 4, hair);
    px(ctx, left + 9, top - 6, 5, 3, hair);
    px(ctx, left - 3, top - 1, 4, 6, hair);
    // Flowing coral headband + animated tails
    px(ctx, left - 1, top + 2, w + 2, 3, accent);
    px(ctx, left + 4, top + 2, 6, 1, accentBright);
    const wave1 = Math.round(Math.sin(elapsed * 9 + (facing > 0 ? 0 : 1)) * 2);
    const wave2 = Math.round(Math.cos(elapsed * 8) * 2);
    px(ctx, left - 9, top + 3 + wave1, 8, 3, accent);
    px(ctx, left - 14, top + 6 + wave2, 7, 2, accent);
    px(ctx, left - 8, top + 7 - wave1, 7, 2, accentBright);
  } else if (def.id === 'volt') {
    // Swept spiky amber boxer hair
    px(ctx, left - 2, top - 5, w + 4, 7, hair);
    px(ctx, left + 4, top - 9, 8, 5, hair);
    px(ctx, left + 11, top - 8, 6, 4, accentBright);
    px(ctx, left - 4, top - 6, 6, 4, hair);
    px(ctx, left + 1, top - 2, 4, 2, accentBright);
  } else if (def.id === 'kira') {
    // Sleek dark hair + ponytail
    px(ctx, left - 2, top - 4, w + 3, 6, hair);
    px(ctx, left - 3, top + 1, 4, 7, hair);
    const sway = Math.round(Math.sin(elapsed * 8) * 2);
    px(ctx, left - 10, top - 1 + sway, 8, 5, hair);
    px(ctx, left - 15, top + 4 - sway, 7, 6, hair);
    // Glowing cyan visor headband
    px(ctx, left - 1, top + 2, w + 2, 3, flash ? PALETTE.white : PALETTE.cyan);
    px(ctx, left + 6, top + 3, 8, 2, flash ? PALETTE.white : '#c8f6ff');
    px(ctx, left + 2, top + 2, 4, 1, flash ? PALETTE.white : PALETTE.mint);
  } else {
    // Iron: tough buzz mohawk + short jaw beard
    px(ctx, left + 2, top - 6, 12, 6, hair);
    px(ctx, left + 5, top - 9, 6, 4, hair);
    px(ctx, left - 1, top + 1, 3, 7, hair);
    px(ctx, left + 2, top + 12, w - 3, 6, hair);
    px(ctx, left + 6, top + 13, 6, 2, skinShade);
    // Riveted steel brow guard
    px(ctx, left - 1, top + 1, w + 1, 3, flash ? PALETTE.white : PALETTE.slate);
    px(ctx, left + 2, top + 1, 4, 1, flash ? PALETTE.white : PALETTE.slateLight);
  }
}

/**
 * Draws an articulated 1991 arcade pixel-art fighter onto a 2D canvas context.
 * Local coordinates assume fighter faces right (+X); flipped automatically when f.facing < 0.
 */
export function drawFighter(ctx, f, defOverride = null, stageIndex = 0) {
  if (!ctx || !f) return;
  const def = defOverride || getFighterById(f.id);
  const c = def.colors;
  const outfitStage = Math.max(0, Math.min(2, Math.floor(stageIndex) || 0));
  const flash = Boolean(f.hitFlash > 0);
  const elapsed = f.animTime || 0;
  const scale = def.id === 'iron' ? 1.12 : def.id === 'kira' ? 0.96 : 1.0;

  // Soft ground shadow (always anchored at GROUND_Y beneath fighter)
  const heightAboveGround = Math.max(0, GROUND_Y - f.y);
  const shadowScale = Math.max(0.45, 1 - heightAboveGround / 220);
  const shadowW = Math.round(52 * scale * shadowScale);
  const shadowH = Math.round(9 * shadowScale);
  ctx.save();
  ctx.globalAlpha = 0.36 * shadowScale;
  ctx.fillStyle = PALETTE.bgDeep;
  ctx.fillRect(Math.round(f.x - shadowW / 2), Math.round(GROUND_Y - shadowH / 2), shadowW, shadowH);
  ctx.globalAlpha = 0.18 * shadowScale;
  ctx.fillRect(Math.round(f.x - (shadowW + 10) / 2), Math.round(GROUND_Y - 2), shadowW + 10, 4);
  ctx.restore();

  const outfit = flash ? PALETTE.white : c.outfit;
  const outfitShade = flash ? PALETTE.white : c.outfitShade;
  const accent = flash ? PALETTE.white : c.accent;
  const accentBright = flash ? PALETTE.white : c.accentBright;
  const skin = flash ? PALETTE.white : c.skin;
  const skinShade = flash ? PALETTE.white : c.skinShade;
  const belt = flash ? PALETTE.white : c.belt;
  const bootColor = flash ? PALETTE.white : (def.id === 'ryuji' ? c.skinShade : '#1b1f26');
  const gloveColor = flash ? PALETTE.white : (def.id === 'volt' ? c.accent : def.id === 'iron' ? PALETTE.amber : c.accent);
  const gloveW = def.id === 'volt' ? 12 : def.id === 'iron' ? 13 : 9;
  const gloveH = def.id === 'volt' ? 11 : def.id === 'iron' ? 11 : 8;
  const limbW = def.id === 'iron' ? 12 : 9;
  const legW = def.id === 'iron' ? 13 : 10;

  // Determine pose geometry in fighter-local coordinates (feet at y=0, facing +X)
  const pose = f.pose || 'idle';
  const breath = Math.round(Math.sin(elapsed * 5.2) * 1.5);
  const walkCycle = Math.sin(elapsed * 13);

  // Default standing idle skeleton
  let hipX = 0;
  let hipY = -36 + breath;
  let shoulderX = 1;
  let shoulderY = -63 + breath;
  let headX = 3;
  let headY = -78 + breath;

  let bFootX = -15, bFootY = -2;
  let fFootX = 14, fFootY = -2;
  let bKneeX = -10, bKneeY = -19;
  let fKneeX = 10, fKneeY = -19;

  let bHandX = -6, bHandY = -50 + breath;
  let fHandX = 19, fHandY = -53 + breath;
  let bElbowX = -12, bElbowY = -48 + breath;
  let fElbowX = 9, fElbowY = -46 + breath;

  let expr = 'neutral';
  let bodyTilt = 0;
  let spinX = 1;

  if (pose === 'walk') {
    const stride = walkCycle * 13;
    const liftB = Math.max(0, -walkCycle) * 5;
    const liftF = Math.max(0, walkCycle) * 5;
    const bob = Math.abs(Math.cos(elapsed * 13)) * -2.5;
    hipY = -36 + bob;
    shoulderY = -63 + bob;
    headY = -78 + bob;
    bFootX = -8 - stride;
    bFootY = -2 - liftB;
    fFootX = 8 + stride;
    fFootY = -2 - liftF;
    bKneeX = -4 - stride * 0.4;
    bKneeY = -19 - liftB * 0.5;
    fKneeX = 6 + stride * 0.4;
    fKneeY = -19 - liftF * 0.5;
    bHandX = -4 + stride * 0.35;
    fHandX = 19 - stride * 0.25;
  } else if (pose === 'crouch') {
    hipX = -2; hipY = -22;
    shoulderX = 4; shoulderY = -44;
    headX = 6; headY = -58;
    bKneeX = -12; bKneeY = -14; bFootX = -14; bFootY = -2;
    fKneeX = 16; fKneeY = -16; fFootX = 12; fFootY = -2;
    bElbowX = -6; bElbowY = -34; bHandX = 10; bHandY = -38;
    fElbowX = 12; fElbowY = -33; fHandX = 20; fHandY = -40;
  } else if (pose === 'block') {
    hipX = -4; hipY = f.crouching ? -22 : -34;
    shoulderX = -3; shoulderY = f.crouching ? -44 : -60;
    headX = -2; headY = f.crouching ? -57 : -74;
    bFootX = -16; fFootX = 10;
    bElbowX = 8; bElbowY = shoulderY + 14; bHandX = 12; bHandY = shoulderY - 3;
    fElbowX = 13; fElbowY = shoulderY + 16; fHandX = 17; fHandY = shoulderY - 1;
  } else if (pose === 'jump') {
    hipX = 0; hipY = -38;
    shoulderX = 2; shoulderY = -64;
    headX = 4; headY = -79;
    bKneeX = -11; bKneeY = -24; bFootX = -16; bFootY = -10;
    fKneeX = 14; fKneeY = -28; fFootX = 12; fFootY = -12;
    bElbowX = -14; bElbowY = -52; bHandX = -12; bHandY = -68;
    fElbowX = 14; fElbowY = -54; fHandX = 20; fHandY = -66;
  } else if (pose === 'punch') {
    const extend = f.movePhase === 'active' ? 1 : f.movePhase === 'startup' ? 0.25 : 0.55;
    hipX = 2; hipY = -35;
    shoulderX = 6 * extend + 1; shoulderY = -62;
    headX = 8 * extend + 2; headY = -77;
    bFootX = -18; fFootX = 18;
    bElbowX = -14; bElbowY = -52; bHandX = -8; bHandY = -48;
    fElbowX = 12 + extend * 10; fElbowY = -58;
    fHandX = 18 + extend * 28; fHandY = -58;
    expr = 'attack';
  } else if (pose === 'crouchPunch') {
    const extend = f.movePhase === 'active' ? 1 : 0.4;
    hipX = 0; hipY = -22;
    shoulderX = 8; shoulderY = -43;
    headX = 10; headY = -57;
    bKneeX = -12; bKneeY = -14; bFootX = -16; bFootY = -2;
    fKneeX = 16; fKneeY = -16; fFootX = 14; fFootY = -2;
    bElbowX = -8; bElbowY = -32; bHandX = -4; bHandY = -30;
    fElbowX = 16 + extend * 8; fElbowY = -36;
    fHandX = 20 + extend * 26; fHandY = -36;
    expr = 'attack';
  } else if (pose === 'kick') {
    const extend = f.movePhase === 'active' ? 1 : f.movePhase === 'startup' ? 0.3 : 0.5;
    hipX = -2; hipY = -36;
    shoulderX = -8; shoulderY = -62;
    headX = -6; headY = -77;
    bFootX = -10; bFootY = -2; bKneeX = -6; bKneeY = -19;
    fKneeX = 14 + extend * 10; fKneeY = -36 - extend * 10;
    fFootX = 18 + extend * 36; fFootY = -34 - extend * 16;
    bElbowX = -18; bElbowY = -50; bHandX = -12; bHandY = -42;
    fElbowX = 6; fElbowY = -54; fHandX = 16; fHandY = -48;
    expr = 'attack';
  } else if (pose === 'sweep') {
    const extend = f.movePhase === 'active' ? 1 : 0.4;
    hipX = -2; hipY = -18;
    shoulderX = -10; shoulderY = -36;
    headX = -10; headY = -50;
    bKneeX = -12; bKneeY = -10; bFootX = -14; bFootY = -2;
    fKneeX = 14 + extend * 12; fKneeY = -10;
    fFootX = 20 + extend * 38; fFootY = -6;
    bElbowX = -18; bElbowY = -22; bHandX = -20; bHandY = -6;
    fElbowX = 6; fElbowY = -30; fHandX = 14; fHandY = -24;
    expr = 'attack';
  } else if (pose === 'airKick') {
    hipX = -4; hipY = -38;
    shoulderX = -8; shoulderY = -63;
    headX = -7; headY = -78;
    bKneeX = -14; bKneeY = -28; bFootX = -22; bFootY = -20;
    fKneeX = 16; fKneeY = -28; fFootX = 42; fFootY = -16;
    bElbowX = -18; bElbowY = -54; bHandX = -14; bHandY = -66;
    fElbowX = 8; fElbowY = -56; fHandX = 20; fHandY = -54;
    expr = 'attack';
  } else if (pose === 'special') {
    expr = 'attack';
    if (def.specialType === 'wave') {
      const push = f.movePhase === 'active' || f.movePhase === 'recovery' ? 1 : 0;
      hipX = -2 + push * 6; hipY = -33;
      shoulderX = -6 + push * 14; shoulderY = -59;
      headX = -4 + push * 15; headY = -74;
      bFootX = -20; fFootX = 20;
      bElbowX = push ? 10 : -14; bElbowY = -48;
      bHandX = push ? 34 : -8; bHandY = -52;
      fElbowX = push ? 14 : -10; fElbowY = -52;
      fHandX = push ? 38 : -4; fHandY = -46;
    } else if (def.specialType === 'surge') {
      hipX = 4; hipY = -32;
      shoulderX = 16; shoulderY = -56;
      headX = 20; headY = -70;
      bFootX = -24; fFootX = 18;
      bElbowX = -8; bElbowY = -48; bHandX = -2; bHandY = -44;
      fElbowX = 24; fElbowY = -54; fHandX = 46; fHandY = -56;
      bodyTilt = 0.22;
    } else if (def.specialType === 'vortex') {
      spinX = Math.cos(elapsed * 32) >= 0 ? 1 : -1;
      hipX = 0; hipY = -42;
      shoulderX = 0; shoulderY = -68;
      headX = 0; headY = -82;
      bKneeX = -14; bKneeY = -30; bFootX = -32; bFootY = -28;
      fKneeX = 18; fKneeY = -34; fFootX = 44; fFootY = -34;
      bHandX = -18; bHandY = -58;
      fHandX = 20; fHandY = -58;
    } else {
      // quake
      const slammed = f.movePhase === 'active' || f.movePhase === 'recovery';
      hipX = 0; hipY = slammed ? -22 : -40;
      shoulderX = slammed ? 10 : -4; shoulderY = slammed ? -42 : -68;
      headX = slammed ? 12 : -2; headY = slammed ? -56 : -83;
      bFootX = -18; fFootX = 18;
      bHandX = slammed ? 22 : -10; bHandY = slammed ? -6 : -94;
      fHandX = slammed ? 30 : 12; fHandY = slammed ? -4 : -92;
      bElbowX = slammed ? 14 : -14; bElbowY = slammed ? -26 : -82;
      fElbowX = slammed ? 20 : 10; fElbowY = slammed ? -26 : -80;
    }
  } else if (pose === 'hitstun') {
    hipX = -6; hipY = -35;
    shoulderX = -12; shoulderY = -60;
    headX = -16; headY = -74;
    bFootX = -20; fFootX = 10;
    bHandX = -24; bHandY = -54;
    fHandX = 2; fHandY = -68;
    expr = 'hit';
    bodyTilt = -0.15;
  } else if (pose === 'knockdown' || pose === 'ko') {
    // Grounded lying silhouette
    ctx.save();
    ctx.translate(Math.round(f.x), Math.round(f.y));
    ctx.scale((f.facing || 1) * scale, scale);
    px(ctx, -38, -14, 34, 12, outfit);
    px(ctx, -34, -10, 26, 6, outfitShade);
    px(ctx, -44, -12, 10, 10, bootColor);
    px(ctx, -8, -16, 26, 14, outfit);
    px(ctx, 2, -16, 5, 14, belt);
    px(ctx, 18, -15, 12, 10, skin);
    px(ctx, 20, -18, 10, 6, flash ? PALETTE.white : c.hair);
    px(ctx, 10, -22, gloveW, gloveH, gloveColor);
    if (pose === 'ko') {
      px(ctx, 22, -12, 4, 2, '#101319');
    }
    ctx.restore();
    return;
  } else if (pose === 'victory') {
    hipX = 0; hipY = -36;
    shoulderX = 0; shoulderY = -64;
    headX = 1; headY = -79;
    bFootX = -14; fFootX = 14;
    bElbowX = -16; bElbowY = -64; bHandX = -18; bHandY = -88;
    fElbowX = 16; fElbowY = -64; fHandX = 18; fHandY = -92;
    expr = 'victory';
  }

  ctx.save();
  ctx.translate(Math.round(f.x), Math.round(f.y));
  ctx.scale((f.facing || 1) * spinX * scale, scale);
  if (bodyTilt !== 0) {
    ctx.rotate(bodyTilt);
  }

  // Super meter glow aura behind fighter when at 100% or executing super
  if (f.superFlash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.55, f.superFlash * 0.8);
    ctx.fillStyle = c.energy;
    ctx.fillRect(-30, -90, 60, 92);
    ctx.restore();
  }

  // Back arm
  drawLimb(ctx, shoulderX - 4, shoulderY + 4, bElbowX, bElbowY, limbW - 1, def.id === 'ryuji' ? outfitShade : skinShade);
  drawLimb(ctx, bElbowX, bElbowY, bHandX, bHandY, limbW - 1, skinShade);
  px(ctx, bHandX - gloveW / 2, bHandY - gloveH / 2, gloveW, gloveH, gloveColor);

  // Back leg
  drawLimb(ctx, hipX - 4, hipY, bKneeX, bKneeY, legW, outfitShade);
  drawLimb(ctx, bKneeX, bKneeY, bFootX, bFootY - 4, legW - 1, def.id === 'kira' ? accent : outfitShade);
  px(ctx, bFootX - 6, bFootY - 5, 13, 6, bootColor);

  // Torso
  const torsoW = def.id === 'iron' ? 30 : def.id === 'kira' ? 21 : 24;
  const torsoH = Math.max(20, Math.abs(shoulderY - hipY) + 4);
  const torsoLeft = Math.round((hipX + shoulderX) / 2 - torsoW / 2);
  const torsoTop = Math.round(shoulderY - 2);

  px(ctx, torsoLeft, torsoTop, torsoW, torsoH, outfit);
  px(ctx, torsoLeft, torsoTop, 5, torsoH, outfitShade);

  // Signature torso details
  if (def.id === 'ryuji') {
    // Classic V-neck gi lapel showing chest skin
    px(ctx, torsoLeft + torsoW / 2 - 2, torsoTop, 8, 12, skin);
    px(ctx, torsoLeft + torsoW / 2 - 4, torsoTop + 2, 3, 14, outfitShade);
    px(ctx, torsoLeft + torsoW / 2 + 4, torsoTop + 2, 3, 14, outfitShade);
    // Flowing black belt + ends
    px(ctx, torsoLeft - 1, torsoTop + torsoH - 5, torsoW + 2, 5, belt);
    const tail = Math.round(Math.sin(elapsed * 8) * 2);
    px(ctx, torsoLeft + 6, torsoTop + torsoH - 2, 4, 10 + tail, belt);
    px(ctx, torsoLeft + 12, torsoTop + torsoH - 2, 4, 8 - tail, belt);
  } else if (def.id === 'volt') {
    // Amber boxing tank trim & waist band
    px(ctx, torsoLeft + 2, torsoTop, 4, torsoH - 4, accent);
    px(ctx, torsoLeft + torsoW - 6, torsoTop, 4, torsoH - 4, accent);
    px(ctx, torsoLeft - 1, torsoTop + torsoH - 6, torsoW + 2, 6, belt);
    px(ctx, torsoLeft + 6, torsoTop + torsoH - 5, torsoW - 12, 3, accent);
  } else if (def.id === 'kira') {
    // Mint kickboxing crop jacket + cyan waist strap
    px(ctx, torsoLeft, torsoTop, torsoW, 6, accent);
    px(ctx, torsoLeft + torsoW - 7, torsoTop + 4, 6, torsoH - 9, accent);
    px(ctx, torsoLeft, torsoTop + torsoH - 5, torsoW, 5, belt);
    px(ctx, torsoLeft + 4, torsoTop + torsoH - 4, 8, 3, accentBright);
  } else {
    // Iron heavy riveted steel shoulder pauldrons & belt buckle
    px(ctx, torsoLeft - 5, torsoTop - 3, 11, 11, flash ? PALETTE.white : PALETTE.slate);
    px(ctx, torsoLeft + torsoW - 6, torsoTop - 3, 11, 11, flash ? PALETTE.white : PALETTE.slateLight);
    px(ctx, torsoLeft + 6, torsoTop + 6, torsoW - 12, 5, accent);
    px(ctx, torsoLeft - 1, torsoTop + torsoH - 7, torsoW + 2, 7, belt);
    px(ctx, torsoLeft + torsoW / 2 - 4, torsoTop + torsoH - 8, 8, 8, flash ? PALETTE.white : PALETTE.amber);
  }

  // Front leg
  drawLimb(ctx, hipX + 4, hipY, fKneeX, fKneeY, legW, outfit, outfitShade);
  drawLimb(ctx, fKneeX, fKneeY, fFootX, fFootY - 4, legW - 1, def.id === 'kira' ? accent : outfit, outfitShade);
  px(ctx, fFootX - 6, fFootY - 5, 14, 7, bootColor);
  if (def.id === 'volt' || def.id === 'kira') {
    px(ctx, fFootX - 4, fFootY - 5, 10, 2, accent);
  }

  // Head
  drawHead(ctx, def, headX, headY, flash, elapsed, f.facing || 1, expr);

  // Front arm
  drawLimb(ctx, shoulderX + 4, shoulderY + 4, fElbowX, fElbowY, limbW, def.id === 'ryuji' ? outfit : skin, def.id === 'ryuji' ? outfitShade : skinShade);
  drawLimb(ctx, fElbowX, fElbowY, fHandX, fHandY, limbW, skin, skinShade);
  px(ctx, fHandX - gloveW / 2, fHandY - gloveH / 2, gloveW, gloveH, gloveColor);
  px(ctx, fHandX - gloveW / 2 + 1, fHandY - gloveH / 2 + 1, Math.max(2, gloveW - 4), 2, accentBright);

  if (outfitStage >= 1) {
    const wrapColor = flash ? PALETTE.white : c.accent;
    px(ctx, torsoLeft + 2, torsoTop + 8, torsoW - 4, 4, wrapColor);
    px(ctx, torsoLeft + 4, torsoTop + 9, torsoW - 8, 1, flash ? PALETTE.white : c.accentBright);
    px(ctx, fHandX - 6, fHandY - 5, 4, 8, wrapColor);
  }
  if (outfitStage >= 2 && !flash) {
    // Later arcade bouts add visible scuffs and torn seams to the same outfit.
    px(ctx, torsoLeft + 2, torsoTop + torsoH - 13, 4, 3, PALETTE.slateDark);
    px(ctx, torsoLeft + 5, torsoTop + torsoH - 10, 3, 2, outfitShade);
    px(ctx, torsoLeft + torsoW - 6, torsoTop + 5, 3, 2, PALETTE.slateDark);
    px(ctx, torsoLeft + torsoW - 4, torsoTop + 7, 2, 2, outfitShade);
    px(ctx, torsoLeft + torsoW - 3, torsoTop + torsoH - 8, 4, 2, c.accent);
  }

  // Impact smear accent on active melee strike
  if (f.movePhase === 'active' && (pose === 'punch' || pose === 'crouchPunch' || pose === 'special' && def.specialType === 'surge')) {
    ctx.save();
    ctx.globalAlpha = 0.72;
    px(ctx, fHandX + 2, fHandY - 5, 14, 10, f.isSuper ? c.energy : PALETTE.cream);
    ctx.restore();
  } else if (f.movePhase === 'active' && (pose === 'kick' || pose === 'sweep' || pose === 'airKick')) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    px(ctx, fFootX + 2, fFootY - 8, 12, 9, PALETTE.cream);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders a crisp pixel-art bust portrait for HUD and Fighter Select cards.
 * Works on any 2D canvas context.
 */
export function drawPortrait(ctx, fighterId, x = 0, y = 0, size = 48) {
  if (!ctx) return;
  const def = getFighterById(fighterId);
  const c = def.colors;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x), Math.round(y));

  const s = size / 48;
  ctx.scale(s, s);

  // Warm recessed backdrop
  px(ctx, 0, 0, 48, 48, PALETTE.bgDeep);
  px(ctx, 2, 2, 44, 44, PALETTE.panel);

  // Subtle accent corner strip
  px(ctx, 2, 36, 44, 10, c.outfitShade);
  px(ctx, 2, 2, 44, 3, c.accent);

  // Shoulders & collar
  px(ctx, 7, 32, 34, 16, c.outfit);
  px(ctx, 7, 32, 8, 16, c.outfitShade);
  if (def.id === 'ryuji') {
    px(ctx, 18, 32, 12, 12, c.skin);
    px(ctx, 15, 33, 4, 15, c.outfitShade);
    px(ctx, 29, 33, 4, 15, c.outfitShade);
  } else if (def.id === 'volt') {
    px(ctx, 14, 32, 5, 16, c.accent);
    px(ctx, 29, 32, 5, 16, c.accent);
  } else if (def.id === 'kira') {
    px(ctx, 10, 32, 28, 7, c.accent);
    px(ctx, 14, 39, 20, 4, PALETTE.cyan);
  } else {
    px(ctx, 4, 30, 12, 12, PALETTE.slate);
    px(ctx, 32, 30, 12, 12, PALETTE.slateLight);
    px(ctx, 16, 36, 16, 5, c.accent);
  }

  // Neck
  px(ctx, 19, 28, 10, 7, c.skinShade);

  // Head & expressive face (slightly zoomed for readability)
  drawHead(ctx, def, 24, 21, false, 0, 1, 'neutral');

  // Crisp inner frame line
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 46, 46);

  ctx.restore();
}
