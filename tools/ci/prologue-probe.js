// tools/ci/prologue-probe.js — 序章找 bug：不是照剧本通关，而是专门去“捣乱”
//   1 念力举人（布伦纳 / 押送员 / 清运员 / 隔着观察窗的技师）→ 任务失败 → 回检查点后能不能接着玩
//   2 故意被发现 → 检查点恢复是否干净（物件状态、NPC 位置、念力状态）
//   3 撞墙：每个可走区域 8 个方向各走 2 游戏秒，记录有没有走出地图 / 穿进实体
//   4 每段过场一开始就按退格跳过；过场里狂点左键 / E
//   5 全程：镜头有没有进到墙里（每秒检查相机是否在实体盒子内）、主角是否掉出地面
// 等待全部按游戏状态轮询（见 state.js）：旧版固定 sleep×2.5 在 swiftshader 下
// 举人/被发现/撞墙都只走了零点几游戏秒，报的全是慢动作假阳性。
const { makeHelpers } = require('./state');
module.exports = async T => {
  const { ev, note, tap, down, up, mouse, mark } = T;
  const H = makeHelpers(T);
  const { snap, waitState, waitPhase, waitGame, aimAt, keyShot } = H;
  const bug = (msg, extra = {}) => note({ bug: msg, ...extra });
  if (!(await H.boot()).ok) { bug('prologue never booted'); return; }
  // 相机穿墙 / 掉出地面的监视器（每 0.5 秒墙钟；判定本身与帧率无关）
  await ev(`(() => { const g = window.__game; window.__probe = { camIn: [], fell: [], oob: [] };
    setInterval(() => { const Q = window.__pro; if (!Q || !Q.S || !Q.cast) return; const c = g.camera.position, S = Q.S, e = Q.cast.eleven.pos;
      if (!Q.inCine) for (const s of S.solids) { if (c.x > s[0] + 0.02 && c.x < s[2] - 0.02 && c.z > s[1] + 0.02 && c.z < s[3] - 0.02 && c.y < 2.6 && c.y > 0.05 && e.z < 14) { window.__probe.camIn.push({ ph: Q.phase, cam: [c.x, c.y, c.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)) }); break; } }
      const gy = S.groundY(e.x, e.z); if (e.y < gy - 0.3) window.__probe.fell.push({ ph: Q.phase, pos: [e.x, e.y, e.z].map(v => +v.toFixed(2)), gy: +gy.toFixed(2) });
      for (const s of S.solids) if (e.x > s[0] + 0.05 && e.x < s[2] - 0.05 && e.z > s[1] + 0.05 && e.z < s[3] - 0.05) { window.__probe.oob.push({ ph: Q.phase, pos: [e.x, e.z].map(v => +v.toFixed(2)), box: s.map(v => +v.toFixed(2)) }); break; }
    }, 500); return 1; })()`);
  const skipTo = async (cp, phase, game = 20) => {
    await ev(`window.__pro.skipTo(${JSON.stringify(cp)})`);
    return waitState(`skipTo(${cp}) 到 ${phase}`, s => s && s.phase === phase && !s.caught, { game });
  };
  // 瞄人：目标点是 cast[who] 头部下方（与 targets.npc_* 的 point 一致），候选确认后才按
  const aimAtActor = async who => {
    const key = await ev(`window.__pro.cast.${who}.key`);
    const aim = await aimAt(async () => ev(`(() => { const g = window.__game, P = window.__pro;
      const h = P.cast.${who}.head(new g.THREE.Vector3()); h.y -= 0.3; return h.toArray(); })()`),
      'npc_' + key, { label: `瞄 ${who}`, game: 3, expectNote: false });
    return { ...aim, key };
  };
  const liftThrow = async (who, label, stand) => {
    if (stand) {
      await ev(`(() => { const P = window.__pro; P.cast.eleven.pos.set(${stand[0]}, 0, ${stand[1]}); return 1; })()`);
      await waitGame(label + ' 站位落稳', 0.3, { expect: false });
    }
    const aim = await aimAtActor(who);
    note({ [label + ' aim']: aim.cand, allowed: aim.s && aim.s.tk.allowed });
    if (!aim.ok) { bug(`${label}: 准星对着 ${who} 但念力目标是 ${aim.cand}（瞄了 3 游戏秒）`, { state: H.summary(aim.s) }); return aim.s; }
    const fail0 = (await snap())?.failCount || 0;
    await mouse('mousePressed');
    // 按住直到人被举起且蓄力 ≥0.6（lifted 非空 + TK.charge），再拍、再扔
    const held = await waitState(label + ' 举起', s => s && s.lifted.length > 0 && s.tk.charge >= 0.6,
      { game: 4, expect: false });
    await keyShot(label + ' 举起来', held.s);
    note({ [label + ' lifted']: held.s && held.s.lifted, charge: held.s && held.s.tk.charge });
    if (!held.ok) bug(`${label}: 按住 4 游戏秒没把 ${who} 举起来`, { state: H.summary(held.s) });
    await T.look(0, -80, 6);
    await mouse('mouseReleased');
    const downed = await waitState(label + ' 落地', s => s && s.lifted.some(l => l.mode === 'down'),
      { game: 6, expect: false });
    await keyShot(label + ' 落地', downed.s);
    note({ [label + ' after']: downed.s && downed.s.lifted });
    // 暴露判定：落地 1.6 游戏秒或举着 6 游戏秒 → missionFail → caught → 回检查点
    // （failScreen 内部是墙钟 setTimeout，恢复以状态为准：caught 先真后假且念力恢复）
    const failed = await waitState(label + ' 任务失败', s => s && (s.caught || (s.failCount || 0) > fail0), { game: 10, expect: false });
    const back = await waitState(label + ' 回检查点', s => s && !s.caught && s.tk.allowed,
      { game: 30, expect: false });
    await keyShot(label + ' 失败后回检查点', back.s);
    const s = back.s || await snap();
    note({ [label + ' restart']: { phase: s && s.phase, cp: s && s.cp, pos: s && s.pos,
      cast: s && s.cast, lifted: s && s.lifted, W: s && s.W } });
    if (!failed.ok) bug(`${label}: 举起 ${who} 后没有任务失败（等了 10 游戏秒）`, { state: H.summary(failed.s) });
    if (!back.ok) bug(`${label}: 任务失败后没回检查点/念力未恢复`, { state: H.summary(back.s) });
    return s;
  };

  // ---------------------------------------------------------------- 1. 00B 举布伦纳
  mark('1 · 00B 念力举布伦纳 → 任务失败');
  if (!(await skipTo('trial', '00B')).ok) bug('skipTo(trial) did not reach 00B');
  await keyShot('00B 试验桌');
  const r1 = await liftThrow('brenner', '00B 布伦纳');
  if (r1 && r1.phase !== '00B') bug('举布伦纳失败后没有回到 00B', { phase: r1.phase });
  if (r1 && r1.cast.brenner && Math.abs(r1.cast.brenner[1]) > 0.05) bug('回检查点后布伦纳还悬在空中', { pos: r1.cast.brenner });
  const s1 = await snap();
  if (s1 && !s1.tk.allowed) bug('回到 00B 后念力不可用', { state: H.summary(s1) });
  // 隔着观察窗举技师（应该举不起来）：瞄 2 游戏秒候选不该变成 npc_carla
  const techAim = await aimAtActor('tech');
  note({ techAim: techAim.cand });
  if (techAim.cand === 'npc_carla') bug('隔着观察窗也能用念力举技师（应该被玻璃挡住，或者让玻璃碎掉）');

  // ---------------------------------------------------------------- 2. 00D 举押送员 / 清运员
  if (H.dead()) { note({ slow: 'probe 整轮预算到点，提前收尾', wallSecs: +H.wall().toFixed(1) }); return; }
  mark('2 · 00D 念力举押送员 → 任务失败');
  await skipTo('corridor', '00D');
  await liftThrow('orderly', '00D 押送员', [10.6, 1.0]);
  mark('2b · 00D 举清运员');
  await liftThrow('cleaner', '00D 清运员', [13.0, 4.0]);

  // ---------------------------------------------------------------- 3. 故意被发现
  if (H.dead()) { note({ slow: 'probe 整轮预算到点，提前收尾', wallSecs: +H.wall().toFixed(1) }); return; }
  mark('3 · 00D 故意走到押送员面前被发现');
  await skipTo('corridor', '00D');
  await down('KeyW');
  const caughtR = await waitState('走到押送员面前被发现', s => s && s.caught, {
    game: 25, expect: false,
    onPoll: async s => { if (s && s.pos && s.cast.orderly) await ev(`(() => { const P = window.__pro, g = window.__game;
      const e = P.cast.eleven.pos, o = P.cast.orderly.pos; g.state.yaw = Math.atan2(-(o.x - e.x), -(o.z - e.z)); return 1; })()`).catch(() => {}); },
  });
  await up('KeyW');
  note({ caught: caughtR.ok, state: H.summary(caughtR.s) });
  await keyShot('00D 被发现', caughtR.s);
  if (!caughtR.ok) bug('走到押送员正面也没被发现（走了 25 游戏秒）', { state: H.summary(caughtR.s) });
  const back3 = await waitState('被发现后回 00D', s => s && s.phase === '00D' && !s.caught && s.canMove,
    { game: 30, expect: false });
  note({ afterCaught: H.summary(back3.s) });
  if (!back3.ok) bug('被发现后没有回到 00D 检查点', { state: H.summary(back3.s) });

  // ---------------------------------------------------------------- 4. 撞墙：每方向跑 2 游戏秒（约 7.8m，足够撞到墙）
  if (H.dead()) { note({ slow: 'probe 整轮预算到点，提前收尾', wallSecs: +H.wall().toFixed(1) }); return; }
  mark('4 · 撞墙 / 穿模');
  for (const cp of ['corridor', 'outside']) {
    await skipTo(cp, cp === 'corridor' ? '00D' : '00F');
    const start = (await snap()).pos;
    for (let k = 0; k < 8; k++) {
      await ev(`(() => { window.__game.state.yaw = ${k} * Math.PI / 4; return 1; })()`);
      await down('KeyW'); await down('ShiftLeft');
      const r = await waitState(`撞墙 ${cp} 方向${k}`, (s, ge) => ge >= 2 || (s && s.caught),
        { game: 5, expect: false });
      await up('ShiftLeft'); await up('KeyW');
      const s = r.s || await snap();
      note({ wall: cp, dir: k, pos: s && s.pos, caught: s && s.caught, gameElapsed: r.gameElapsed });
      if (s && s.caught) await waitState('撞墙被抓后恢复', x => x && !x.caught && x.canMove,
        { game: 30, expect: false });
      await ev(`(() => { const P = window.__pro; P.cast.eleven.pos.set(${start[0]}, ${start[1]}, ${start[2]}); return 1; })()`);
      await waitGame('撞墙复位', 0.2, { expect: false });
    }
    await keyShot('撞墙 ' + cp);
  }

  // ---------------------------------------------------------------- 5. 跳过所有过场 + 过场里乱点
  if (H.dead()) { note({ slow: 'probe 整轮预算到点，提前收尾', wallSecs: +H.wall().toFixed(1) }); return; }
  mark('5 · 开场：过场里狂点左键 / E，然后跳过');
  await ev('window.__pro.skipTo("intro")');
  await waitPhase('00A', 20, { expect: false });
  for (let i = 0; i < 12; i++) { await mouse('mousePressed'); await T.sleep(40); await mouse('mouseReleased'); await tap('KeyE'); await T.sleep(120); }
  // 反复退格跳过场，直到进 00B（每跳一次等状态变化，不按墙钟猜）
  const toB = await waitState('跳开场进 00B', s => s && s.phase === '00B', {
    game: 40, expect: false,
    onPoll: async s => { if (s && s.inCine) await tap('Backspace'); },
  });
  if (!toB.ok) bug('开场狂点 + 跳过后到不了 00B（40 游戏秒）', { state: H.summary(toB.s) });
  note({ afterSkipIntro: H.summary(toB.s) });
  await keyShot('跳过开场后', toB.s);
  // 00B 直接推过线（sliderX>0.16 且停稳即进 00C 流程），然后 00C 一开始就跳
  await ev('window.__pro.W.sliderX = 0.3');
  const toC = await waitPhase('00C', 25, { expect: false });
  if (!toC.ok) bug('滑块过线后不进 00C（25 游戏秒）', { state: H.summary(toC.s) });
  const toD = await waitState('跳 00C 进 00D', s => s && s.phase === '00D', {
    game: 60, expect: false,
    onPoll: async s => { if (s && s.inCine) await tap('Backspace'); },
  });
  if (!toD.ok) bug('00C 跳过后不进 00D（60 游戏秒）', { state: H.summary(toD.s) });
  note({ afterSkip00C: H.summary(toD.s) });
  await keyShot('跳过 00C 后', toD.s);
  const e6 = toD.s && toD.s.pos;
  if (e6 && Math.hypot(e6[0] - 9.2, e6[2] - 2.25) > 0.6) bug('跳过 00C 后十一不在布柜凹位', { pos: e6 });

  // ---------------------------------------------------------------- 汇总
  mark('汇总');
  const pr = await ev('window.__probe');
  note({ camInsideWall: pr.camIn.slice(0, 20), camInsideWallCount: pr.camIn.length, fell: pr.fell.slice(0, 10), insideSolid: pr.oob.slice(0, 20), insideSolidCount: pr.oob.length });
  if (pr.camIn.length) bug(`镜头进到墙里 ${pr.camIn.length} 次`, { first: pr.camIn[0] });
  if (pr.fell.length) bug(`十一掉到地面以下 ${pr.fell.length} 次`, { first: pr.fell[0] });
  if (pr.oob.length) bug(`十一站进了实体里 ${pr.oob.length} 次`, { first: pr.oob[0] });
  note({ probeDone: true, rate: H.rate(), wallSecs: +H.wall().toFixed(1) });
};
