// tools/ci/state.js — 按游戏状态等待的共享层（prologue-play / prologue-probe 共用）。
//
// 背景：CI 是 swiftshader 软件渲染，fps 0.4–1.0，游戏 dt 上限 0.05（web/game.js），
// 游戏时间只有墙钟的约 1/25–1/45。旧脚本固定 sleep×2.5，蓄力/走路/过场全在半路被
// 判超时，级联出一堆假阳性（cart 推不动、strut 不入槽、walkTo stuck……）。
// 这里所有关键等待都改成轮询 window.__pro 的真实状态，并以「游戏秒」为预算：
//   - 游戏时间（__pro.t）走满预算还没到目标状态 → 真卡死，note 里记 bug + 当时状态；
//   - 墙钟先到上限、游戏时间只走了预算的一小截 → 只是慢，note 里记 slow，不记 bug。
// 墙钟上限按实测游戏速率（Δ__pro.t / Δ墙钟）动态算，不再写死倍率；SLOW 环境变量
// 只用来给初始速率一个猜测，实测后即被覆盖。另有整轮墙钟预算（BUDGET_MIN，默认
// 108 分钟，workflow timeout 是 120），到点主动收尾，保证 result.json 能写出来上传。
//
// 状态字段依据（web/prologue.js，均已 grep 核对，不要凭空加）：
//   __pro.phase / cp / canMove / inCine / sus / caught / t / fps / epoch
//   __pro.cast.eleven.pos（及其余 cast 的 pos/key）、__pro.TK{allowed,holding,charge,strain,cand,fatigue}
//   __pro.W{sliderX,sliderV,cartZ,cartV,cartHit,mDoor,strut,strutSeated,flap,flapLatched,
//           van{x,z,speed},ambFlipped,ambN,red}
//   __pro.S.SLOT_ANGLE / fenceZ / culvert{x,zMouth}、__pro.amb()、__pro.lifted()、__pro.debug()
//   蓄力：TK.charge 以 dt/1.05 涨满，满后 TK.strain 以 dt/2.3 涨，strain=1 强制松手。
const SNAP_EXPR = `(() => { const P = window.__pro; if (!P || !P.cast || !P.W) return null;
  const W = P.W, TK = P.TK || {}, r2 = v => +(+v).toFixed(2), r3 = v => +(+v).toFixed(3);
  const pos = a => a && a.pos ? a.pos.toArray().map(r2) : null;
  return { phase: P.phase, cp: P.cp, canMove: !!P.canMove, inCine: !!P.inCine, sus: r2(P.sus || 0),
    caught: !!P.caught, failCount: P.failCount || 0, t: r3(P.t || 0), fps: P.fps ? r2(P.fps) : null, epoch: P.epoch,
    pos: pos(P.cast.eleven), yaw: window.__game ? r2(window.__game.state.yaw) : null,
    pitch: window.__game ? r2(window.__game.state.pitch) : null,
    cam: window.__game ? window.__game.camera.position.toArray().map(r2) : null,
    tk: { allowed: !!TK.allowed, holding: !!TK.holding, charge: r2(TK.charge || 0), strain: r2(TK.strain || 0),
      cand: TK.cand ? TK.cand.id : null, fatigue: r2(TK.fatigue || 0) },
    W: { sliderX: r3(W.sliderX), sliderV: r2(W.sliderV), cartZ: r2(W.cartZ), cartV: r2(W.cartV), cartHit: !!W.cartHit,
      mDoor: r2(W.mDoor), strut: r2(W.strut), strutSeated: !!W.strutSeated, flap: r2(W.flap), flapLatched: !!W.flapLatched,
      vanX: r2(W.van.x), vanZ: r2(W.van.z), vanSpeed: r2(W.van.speed), ambFlipped: W.ambFlipped || 0, ambN: W.ambN || 0,
      red: r2(W.red || 0) },
    cast: { brenner: pos(P.cast.brenner), tech: pos(P.cast.tech), orderly: pos(P.cast.orderly), cleaner: pos(P.cast.cleaner) },
    amb: P.amb ? P.amb() : null, lifted: P.lifted ? P.lifted() : [],
    slot: P.S ? P.S.SLOT_ANGLE : null, fenceZ: P.S ? P.S.fenceZ : null,
    culvert: P.S && P.S.culvert ? { x: P.S.culvert.x, zMouth: P.S.culvert.zMouth } : null }; })()`;

function makeHelpers(T, opts = {}) {
  const budgetMs = (+(process.env.BUDGET_MIN || opts.budgetMin || 108)) * 60000;
  const t0Wall = Date.now();
  let rate = (+process.env.SLOW || 1) > 1 ? 0.04 : 1;   // 游戏秒/墙钟秒，实测后覆盖
  let prev = null;                                        // {t, wall} 上一次快照
  const wall = () => (Date.now() - t0Wall) / 1000;
  const dead = () => Date.now() - t0Wall > budgetMs;

  async function snap() {
    let s = null;
    try { s = await T.ev(SNAP_EXPR); } catch { s = null; }
    if (s && typeof s.t === 'number') {
      const now = Date.now();
      if (prev && now - prev.wall > 1000 && s.t > prev.t) {
        const r = (s.t - prev.t) / ((now - prev.wall) / 1000);
        if (r > 0.001 && r < 3) rate = Math.min(2, Math.max(0.002, rate * 0.7 + r * 0.3));
      }
      if (!prev || now - prev.wall > 1000) prev = { t: s.t, wall: now };
    }
    return s;
  }
  // yaw/pitch/cam 一并记：瞄准失败时要分清是准星角度、相机塌陷（camCur 被叶丛/墙逼近
  // 后 camLift 改向，实际朝向≠yaw/pitch）还是判定问题，只记 pos/cand 分不出来。
  const summary = s => s ? { phase: s.phase, cp: s.cp, pos: s.pos, yaw: s.yaw, pitch: s.pitch, cam: s.cam,
    canMove: s.canMove, inCine: s.inCine,
    sus: s.sus, caught: s.caught, t: s.t, fps: s.fps, tk: s.tk, W: s.W } : null;

  // 核心等待：pred(snap) 为真即成功；预算以游戏秒计，墙钟上限按实测速率动态算。
  // 返回 {ok, reason: ok|stuck|slow|budget|gone, s, gameElapsed, wallElapsed, rate}
  // stuck（游戏时间走满预算仍未到）记 bug；slow（墙钟到顶但游戏只走一小截）只记 slow。
  async function waitState(label, pred, o = {}) {
    const game = o.game ?? 30, poll = o.poll ?? 400;
    const startWall = Date.now(); let startT = null, s = null;
    while (true) {
      s = await snap();
      if (s && startT === null) startT = s.t;
      const gameElapsed = s && startT !== null ? +(s.t - startT).toFixed(2) : 0;
      const wallElapsed = +((Date.now() - startWall) / 1000).toFixed(1);
      let ok = false;
      try { ok = !!pred(s, gameElapsed, wallElapsed); } catch { ok = false; }
      if (ok) return { ok: true, reason: 'ok', s, gameElapsed, wallElapsed, rate: +rate.toFixed(3) };
      if (o.onPoll) { try { await o.onPoll(s, gameElapsed, wallElapsed); } catch (e) { T.note({ onPollErr: String(e && e.message || e) }); } }
      const cap = o.wallCap ?? Math.min(2400, Math.max(90, game / rate * 2.2));
      let reason = null;
      if (dead()) reason = 'budget';
      else if (s && gameElapsed >= game) reason = 'stuck';
      else if (wallElapsed > cap && gameElapsed < game * 0.35) reason = 'slow';
      else if (wallElapsed > cap * 2.5) reason = 'slow';
      else if (!s && wallElapsed > Math.min(cap, 120)) reason = 'gone';
      if (reason) {
        const rec = { label, reason, gameElapsed, gameBudget: game, wallElapsed, rate: +rate.toFixed(3), state: summary(s) };
        if (o.expect !== false) T.note(reason === 'stuck' ? { bug: `${label}: 游戏时间走满 ${game}s 仍未到目标状态（真卡死/判定问题）`, ...rec }
          : { slow: `${label}: 墙钟 ${wallElapsed}s 游戏只走 ${gameElapsed}s（慢，非判定问题）`, ...rec });
        else T.note({ timeout: rec });
        return { ok: false, reason, s, gameElapsed, wallElapsed, rate: +rate.toFixed(3) };
      }
      await T.sleep(poll);
    }
  }
  const waitPhase = (p, game = 30, o = {}) => waitState(`phase=${p}`, s => s && s.phase === p, { game, ...o });
  // 纯游戏时间等待（撞墙测试、过场里停留等）：等 __pro.t 推进 secs 游戏秒
  const waitGame = (label, secs, o = {}) => waitState(label, (s, ge) => s && ge >= secs, { game: secs + 2, ...o });

  // 瞄准：反复把 yaw/pitch 设向目标点（相机在动），直到念力候选 tk.cand 变成期望目标。
  // getPoint: [x,y,z] 或 (snap)=>[x,y,z]（可 async）。按错目标会举起 NPC 导致任务失败，
  // 所以按下左键前必须先在这里确认 cand，确认不了就不按。
  async function aimAt(getPoint, expect, o = {}) {
    const game = o.game ?? 2.5, label = o.label || `aim ${expect}`;
    const startWall = Date.now(); let startT = null, s = null;
    while (true) {
      s = await snap();
      if (s && startT === null) startT = s.t;
      if (s && expect && s.tk.cand === expect) return { ok: true, s, cand: s.tk.cand };
      const ge = s && startT !== null ? s.t - startT : 0;
      // o.wallCap：站位型瞄准（网片）瞄不中是站位/相机状态问题，同站位多等无用，
      // 调用方给小墙钟上限、换站位重试，别在同一姿势烧满默认上限。
      if (dead() || (s && ge >= game) || Date.now() - startWall > (o.wallCap ?? Math.max(60000, game / rate * 2200))) {
        const rec = { label, expect, cand: s && s.tk.cand, gameElapsed: +ge.toFixed(2), state: summary(s) };
        if (o.expectNote !== false) T.note(ge >= game ? { bug: `${label}: 瞄了 ${game} 游戏秒候选仍不是 ${expect}`, ...rec }
          : { slow: `${label}: 墙钟超时候选仍不是 ${expect}`, ...rec });
        return { ok: false, s, cand: s && s.tk.cand };
      }
      let p = null; try { p = typeof getPoint === 'function' ? await getPoint(s) : getPoint; } catch { p = null; }
      if (p) await T.ev(`(() => { const g = window.__game, c = g.camera.position, S = g.state;
        const dx = ${p[0]} - c.x, dy = ${p[1]} - c.y, dz = ${p[2]} - c.z;
        S.yaw = Math.atan2(-dx, -dz); S.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return 1; })()`).catch(() => {});
      await T.sleep(350);
    }
  }

  // 按住左键直到 until(snap) 成立（蓄力到某值 / 支杆压到底 / 网片 latch）。
  // mid: {when(s), shot:'名字'} 中途状态截图一次。strain 接近 1（强制松手）或
  // 游戏预算走满就松手并报原因，绝不按墙钟硬等。
  async function pressHold(o) {
    const game = o.game ?? 4;
    let s = await snap();
    if (o.expectCand && (!s || s.tk.cand !== o.expectCand)) {
      T.note({ bug: `${o.label}: 按下前候选是 ${s && s.tk.cand}，不是 ${o.expectCand}，拒绝按下（防举错人）`, state: summary(s) });
      return { ok: false, reason: 'wrong-cand', s };
    }
    await T.mouse('mousePressed');
    const startWall = Date.now(); let startT = s ? s.t : null, shotDone = false, reason = 'stuck';
    try {
      while (true) {
        s = await snap();
        if (s && startT === null) startT = s.t;
        const ge = s && startT !== null ? s.t - startT : 0;
        if (s && o.until(s)) { reason = 'ok'; break; }
        if (o.mid && !shotDone && s && o.mid.when(s)) { shotDone = true; try { await keyShot(o.mid.shot, s); } catch {} continue; }
        if (s && !s.tk.holding && ge > 0.25) { reason = 'released-early'; break; }
        if (s && s.tk.strain >= 0.9) { reason = 'strain'; break; }
        if (dead()) { reason = 'budget'; break; }
        if (s && ge >= game) { reason = 'stuck'; break; }
        if (Date.now() - startWall > Math.max(90000, game / rate * 2200)) { reason = 'slow'; break; }
        await T.sleep(300);
      }
    } finally { await T.mouse('mouseReleased').catch(() => {}); }
    const rec = { label: o.label, reason, charge: s && s.tk.charge, strain: s && s.tk.strain, state: summary(s) };
    T.note({ hold: rec });
    if (reason === 'stuck') T.note({ bug: `${o.label}: 按住 ${game} 游戏秒未达目标`, ...rec });
    if (reason === 'slow' || reason === 'budget') T.note({ slow: `${o.label}: ${reason}`, ...rec });
    return { ok: reason === 'ok', reason, s };
  }
  const holdCharge = (target, o = {}) => pressHold({ game: 3, ...o, label: o.label || `蓄力到 ${target}`,
    until: s => s.tk.charge >= target });

  // 走路：每轮按当前位置重新转向目标，到达（距离<tol）即停。
  // stuck 判定按游戏时间：canMove 且游戏时间推进 ≥3 秒位移 <0.05m 才算真卡住；
  // 帧间隔 1–2.5 秒墙钟时旧判定（12 次 150ms 轮询位置不变）必然误报。
  async function walkTo(x, z, o = {}) {
    const tol = o.tol ?? 0.35, run = !!o.run;
    let s = await snap();
    const d0 = s && s.pos ? Math.hypot(x - s.pos[0], z - s.pos[2]) : 10;
    const game = o.game ?? Math.max(6, d0 / (run ? 3.9 : 1.45) * 2.5 + 4);
    await T.down('KeyW'); if (run) await T.down('ShiftLeft');
    const startWall = Date.now(); let startT = s ? s.t : null, epoch0 = s ? s.epoch : null;
    let anchor = s && s.pos ? { x: s.pos[0], z: s.pos[2], t: s.t } : null;
    let res = 'stuck', lastPos = s && s.pos;
    try {
      while (true) {
        // 转向 + 取状态一次完成
        s = await T.ev(`(() => { const P = window.__pro, g = window.__game; if (!P || !P.cast) return null;
          const p = P.cast.eleven.pos, dx = ${x} - p.x, dz = ${z} - p.z;
          if (P.canMove) { g.state.yaw = Math.atan2(-dx, -dz); g.state.pitch = ${o.pitch ?? -0.15}; }
          return 1; })()`).then(() => snap()).catch(() => snap());
        if (!s || !s.pos) { res = 'gone'; break; }
        if (startT === null) { startT = s.t; epoch0 = s.epoch; }
        const ge = s.t - startT, we = (Date.now() - startWall) / 1000;
        const d = Math.hypot(x - s.pos[0], z - s.pos[2]);
        if (o.onPoll) { try { await o.onPoll(s, d); } catch (e) { T.note({ onPollErr: String(e && e.message || e) }); } }
        if (d < tol) { res = 'arrived'; break; }
        if (o.stopWhen && o.stopWhen(s)) { res = 'stop-state'; break; }
        if (s.caught) { res = 'caught'; break; }
        if (epoch0 !== null && s.epoch !== epoch0) { res = 'reset'; break; }
        if (lastPos && Math.hypot(s.pos[0] - lastPos[0], s.pos[2] - lastPos[2]) > 3) { res = 'reset'; break; }
        lastPos = s.pos;
        if (!anchor || Math.hypot(s.pos[0] - anchor.x, s.pos[2] - anchor.z) > 0.05 || !s.canMove)
          anchor = { x: s.pos[0], z: s.pos[2], t: s.t };
        else if (s.canMove && s.t - anchor.t >= 3) { res = 'stuck'; break; }
        if (dead()) { res = 'budget'; break; }
        if (ge >= game) { res = 'stuck'; break; }
        if (we > Math.max(120, game / rate * 2.2) && ge < game * 0.35) { res = 'slow'; break; }
        await T.sleep(350);
      }
    } finally { if (run) await T.up('ShiftLeft').catch(() => {}); await T.up('KeyW').catch(() => {}); }
    const rec = { walk: [x, z], res, pos: s && s.pos, phase: s && s.phase,
      gameElapsed: s && startT !== null ? +(s.t - startT).toFixed(2) : null,
      wallElapsed: +((Date.now() - startWall) / 1000).toFixed(1), rate: +rate.toFixed(3), state: summary(s) };
    T.note(rec);
    if (res === 'stuck' || res === 'caught') { await T.shot(`walk ${res} → ${x},${z}`);
      T.note({ bug: `walkTo ${x},${z} ended "${res}"`, ...rec }); }
    if (res === 'slow' || res === 'budget') T.note({ slow: `walkTo ${x},${z} ended "${res}"`, ...rec });
    return res;
  }

  // 关键截图：先记当时状态再拍，保证名字和状态对得上（同机位对比靠这个）。
  async function keyShot(name, s) {
    const st = s || await snap();
    T.note({ shot: name, state: summary(st) });
    return T.shot(name);
  }

  async function boot() {
    T.mark('boot');
    // boot 含着色器编译/光照贴图，是墙钟活；给足 10 分钟墙钟，状态到了立刻走。
    const r = await waitState('boot 完成（phase 离开 boot）',
      s => s && s.phase && s.phase !== 'boot', { game: 9999, wallCap: 600 });
    T.note({ started: r.ok, rate: r.rate, state: summary(r.s) });
    if (r.ok) await T.lockPointer();
    return r;
  }

  async function skipCine(label = '跳过场') {
    const s = await snap();
    if (!s || !s.inCine) return false;
    const ph = s.phase;
    await T.tap('Backspace');
    await waitState(label, x => x && (!x.inCine || x.phase !== ph), { game: 6, expect: false });
    return true;
  }

  return { snap, summary, waitState, waitPhase, waitGame, aimAt, pressHold, holdCharge,
    walkTo, keyShot, boot, skipCine, dead, wall, rate: () => +rate.toFixed(3) };
}
module.exports = { makeHelpers, SNAP_EXPR };
