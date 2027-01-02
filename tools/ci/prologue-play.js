// tools/ci/prologue-play.js — 序章全程通关（真实键鼠；相机朝向按鼠标的方式直接设）。
// env FROM = intro|trial|corridor|outside|slope   SKIPCINE=1 → 过场按退格跳过
//     SLOW = 旧倍率，仅作初始游戏速率猜测（见 state.js）；BUDGET_MIN = 整轮墙钟预算
// 所有关键等待按游戏状态轮询（phase/位置/物件状态），预算以游戏秒计：
// swiftshader 下游戏时间只有墙钟 1/25–1/45，固定 sleep 必然级联假阳性。
// 关键动作失败（真卡死/被抓/慢到预算）就停在当场报状态，不再带着错 phase
// 继续拍一堆名实不符的截图。
const { makeHelpers } = require('./state');
module.exports = async T => {
  const { note, mark } = T;
  const H = makeHelpers(T);
  const { snap, waitState, waitPhase, aimAt, pressHold, holdCharge, walkTo, keyShot } = H;
  const from = process.env.FROM || 'intro';
  const skip = process.env.SKIPCINE === '1';
  class Abort extends Error {}
  const must = (r, label) => { if (!r || !r.ok) throw new Abort(`${label}: ${r ? r.reason : 'no result'}`); return r; };
  const mustWalk = async (x, z, o = {}) => {
    const res = await walkTo(x, z, o);
    if (res !== 'arrived' && res !== 'stop-state') throw new Abort(`walkTo ${x},${z}: ${res}`);
    return res;
  };
  // 过场里按游戏时间点拍（镜头位置由游戏时间决定，墙钟 sleep 拍到的全是漂移图）
  const cineShots = async (phase, points, gameBudget) => {
    const done = new Set();
    const r = await waitState(`${phase} 过场结束`, s => s && s.phase !== phase, {
      game: gameBudget, expect: false,
      onPoll: async (s, ge) => {
        if (!s || s.phase !== phase) return;
        for (const [at, name] of points) if (ge >= at && !done.has(name)) { done.add(name); await keyShot(name, s); break; }
        if (skip && done.size >= 1) await H.skipCine(`跳 ${phase}`);
      },
    });
    return r;
  };

  try {
    must(await H.boot(), 'boot');

    // ---------------------------------------------------------------- 00A
    if (from === 'intro') {
      mark('00A 开场演出');
      await waitPhase('00A', 10, { expect: false });
      // phase=00A 在着色器编译/黑场期间就已设置，过场镜头要等 inCine 才开始；
      // 截图时间点从 inCine 起算，否则拍到黑场/漂移图。
      await waitState('00A 过场开始', s => s && s.inCine, { game: 9999, wallCap: 600, expect: false });
      await cineShots('00A', [[0.6, '00A 腕带特写'], [3.2, '00A 焦点移到玻璃后'], [5.6, '00A 抬到齐眼'],
        [9.4, '00A 布伦纳'], [12.5, '00A 对话']], 45);
      must(await waitPhase('00B', 20), '00B 到达');
    }
    // ---------------------------------------------------------------- 00B 滑块
    if (from === 'intro' || from === 'trial') {
      mark('00B 推滑块');
      must(await waitPhase('00B', 30), '00B 到达');
      await keyShot('00B 坐着看桌面');
      let ok = false;
      for (let tries = 1; tries <= 3 && !ok; tries++) {
        const s = await snap();
        if (s.W.sliderX > 0.16) { ok = true; break; }
        // 滑块世界坐标 = table(0,0,0.15) + (sliderX,0.8,0)，与 targets.slider.point 一致
        const aim = await aimAt(x => [x.W.sliderX, 0.8, 0.15], 'slider', { label: '00B 瞄滑块' });
        if (!aim.ok) { note({ sliderTry: tries, aimFail: aim.cand }); continue; }
        // 蓄力到 0.85 再松：sliderV=0.25+0.85*1.95≈1.91，滑行距离足够过线撞挡块
        const hold = await holdCharge(0.85, { label: '00B 滑块蓄力', expectCand: 'slider',
          mid: { when: x => x.tk.charge >= 0.45, shot: '00B 蓄力' } });
        if (!hold.ok) { note({ sliderTry: tries, holdFail: hold.reason }); continue; }
        const r = await waitState('00B 滑块过线停稳', x => x && x.W.sliderX > 0.16 && x.W.sliderV === 0,
          { game: 5, expect: false });
        note({ sliderTry: tries, sliderX: r.s && r.s.W.sliderX, ok: r.ok });
        if (r.ok) { ok = true; await keyShot('00B 过线', r.s); }
        else await waitState('00B 滑块停下', x => x && x.W.sliderV === 0, { game: 4, expect: false });
      }
      if (!ok) throw new Abort('00B 滑块 3 次未过线');
      must(await waitPhase('00C', 20), '00C 到达');
    }
    // ---------------------------------------------------------------- 00C 演出
    if (from === 'intro' || from === 'trial') {
      mark('00C 三声闷响 / 红光');
      let redShot = false;
      const r = await waitState('00C 结束进 00D', s => s && s.phase === '00D', {
        game: 75, expect: false,
        onPoll: async (s, ge) => {
          if (!s) return;
          if (!redShot && s.W.red > 0.1) { redShot = true; await keyShot('00C 红光', s); return; }
          if (skip) await H.skipCine('跳 00C');
        },
      });
      if (!r.ok) { await keyShot('stuck before 00D', r.s); throw new Abort(`00D 到达: ${r.reason}`); }
      if (!redShot && !skip) note({ slow: '00C 红光时刻未拍到（轮询间隙错过 W.red>0.1）' });
    }
    // ---------------------------------------------------------------- 00D 布车
    if (['intro', 'trial', 'corridor'].includes(from)) {
      mark('00D 布车引开押送员');
      must(await waitPhase('00D', 20), '00D 到达');
      await keyShot('00D 布柜凹位');
      let ok = false;
      for (let tries = 1; tries <= 3 && !ok; tries++) {
        if ((await snap()).W.cartHit) { ok = true; break; }
        const aim = await aimAt(x => [13.2, 0.75, x.W.cartZ], 'cart', { label: '00D 瞄布车' });
        if (!aim.ok) { note({ cartTry: tries, aimFail: aim.cand }); continue; }
        // 蓄力 0.8：cartV=-(0.7+0.8*2.6)=-2.78，减速 0.32，4.3m 外撞挡条时速度仍 >0.2 → cartHit
        const hold = await holdCharge(0.8, { label: '00D 布车蓄力', expectCand: 'cart',
          mid: { when: x => x.tk.charge >= 0.45, shot: '00D 对准布车 蓄力' } });
        if (!hold.ok) { note({ cartTry: tries, holdFail: hold.reason }); continue; }
        const r = await waitState('00D 布车撞挡条', x => x && x.W.cartHit, { game: 6, expect: false });
        note({ cartTry: tries, cartZ: r.s && r.s.W.cartZ, cartHit: r.ok });
        if (r.ok) { ok = true; await keyShot('00D 布车滚下坡', r.s); }
        else await waitState('00D 布车停下', x => x && x.W.cartV === 0, { game: 6, expect: false });
      }
      if (!ok) throw new Abort('00D 布车 3 次未撞挡条');
      await keyShot('00D 押送员去看');
      // 等清运员走过丁字口往北（z<-2）再出凹位，避免迎面撞上被发现；
      // 他从维修门 (13,10.2) 走到 (13.4,-4.6)，约 11 游戏秒。
      must(await waitState('00D 清运员走远', s => s && s.cast.cleaner && s.cast.cleaner[2] < -2,
        { game: 25 }), '00D 清运员走远');
      await keyShot('00D 清运员走远');
      await mustWalk(11.0, 1.0, { run: true });
      await mustWalk(13.0, 2.6, { run: true });
      await keyShot('00D 丁字口 · 洗衣标牌');
      await mustWalk(13.0, 5.0, { run: true });   // z>4.5 且 x>11.8 触发 00E
    }
    // ---------------------------------------------------------------- 00E 维修门
    if (['intro', 'trial', 'corridor'].includes(from)) {
      mark('00E 维修门支杆');
      must(await waitPhase('00E', 15), '00E 到达');
      await mustWalk(13.2, 9.2, { run: true });
      await keyShot('00E 维修门');
      let seated = false;
      for (let tries = 1; tries <= 3 && !seated; tries++) {
        let s = await snap();
        if (s.W.strutSeated) { seated = true; break; }
        if (s.W.mDoor < 0.86) {
          // 门角已越过槽口（SLOT_ANGLE=0.96，入槽窗口 ±0.1）：压支杆也入不了槽。
          // mdoor 目标只在 mDoor<0.4 时开，所以先等门回关到 <0.38 再推开重来。
          must(await waitState('00E 等门关小可推', x => x && x.W.mDoor < 0.38, { game: 14 }), '00E 等门关小');
          const aimD = await aimAt(x => [12.4 + Math.cos(x.W.mDoor) * 0.95, 1.0, 11.25 + Math.sin(x.W.mDoor) * 0.95],
            'mdoor', { label: '00E 瞄维修门' });
          if (!aimD.ok) { note({ strutTry: tries, aimDoorFail: aimD.cand }); continue; }
          const holdD = await holdCharge(0.7, { label: '00E 推开维修门', expectCand: 'mdoor' });
          if (!holdD.ok) { note({ strutTry: tries, holdDoorFail: holdD.reason }); continue; }
          must(await waitState('00E 门推开', x => x && x.W.mDoor > 1.15, { game: 4 }), '00E 门推开');
          await keyShot('00E 维修门推开');
          s = await snap();
        }
        // 支杆尖端世界坐标随 strut 角动，用 S.strutTip 实测（与 targets.strut.point 一致）
        const tip = await T.ev('window.__pro.S.strutTip.getWorldPosition(new window.__game.THREE.Vector3()).toArray()');
        const aimS = await aimAt(tip, 'strut', { label: '00E 瞄支杆' });
        if (!aimS.ok) { note({ strutTry: tries, aimStrutFail: aimS.cand }); continue; }
        // 按住压到底（strut<0.08）就松手：压到底后松手支杆不弹回，
        // 门以 0.085 rad/游戏秒回关到槽口 SLOT_ANGLE=0.96±0.1 时自动入槽。
        const hold = await pressHold({ label: '00E 压支杆', expectCand: 'strut', game: 4,
          until: x => x.W.strutSeated || x.W.strut < 0.08,
          mid: { when: x => x.W.strut < 0.55, shot: '00E 支杆压下' } });
        if (!hold.ok && hold.reason !== 'released-early') { note({ strutTry: tries, holdFail: hold.reason }); continue; }
        const r = await waitState('00E 支杆入槽', x => x && x.W.strutSeated, { game: 12, expect: false });
        note({ strutTry: tries, mDoor: r.s && r.s.W.mDoor, strut: r.s && r.s.W.strut, seated: r.ok });
        seated = r.ok;
      }
      if (!seated) throw new Abort('00E 支杆 3 次未入槽');
      await keyShot('00E 支杆入槽');
      await mustWalk(13.35, 10.7, { run: true });
      await mustWalk(13.35, 12.4, { run: true });   // z>11.75 触发出门，约 1.2 游戏秒后进 00F
      await keyShot('00E 钻出门');
    }
    // ---------------------------------------------------------------- 00F 围栏（被车灯抓到可从 outside 检查点重来一次）
    if (['intro', 'trial', 'corridor', 'outside'].includes(from)) {
      mark('00F 室外 · 躲车 · 围栏');
      let doneF = false;
      for (let attempt = 1; attempt <= 2 && !doneF; attempt++) {
        try {
          must(await waitPhase('00F', 20), '00F 到达');
          if (attempt === 1) await keyShot('00F 室外 · 雨夜');
          await mustWalk(8.5, 12.45, { run: true });   // 垃圾箱西北角：斜射车灯下 (9.6,12.4) 射线擦箱北缘不挡，实测 sus 涨满被抓
          await keyShot('00F 垃圾箱后面');
          // 白车 2.5 游戏秒后从 x≈58 以 3m/s 往西开；等它开过垃圾箱（x<6）再走，
          // 中途 x<30 拍车灯扫过。整段约 20 游戏秒，旧脚本 60s×2.5 墙钟根本等不到。
          let vanShot = false;
          const vanR = await waitState('00F 白车开过', s => s && (s.W.vanX < 6 || s.caught), {
            game: 32,
            onPoll: async s => { if (s && !vanShot && s.W.vanX < 30) { vanShot = true; await keyShot('00F 白车车灯扫过', s); } },
          });
          if (vanR.s && vanR.s.caught) throw new Abort('00F 躲车时被车灯抓到 caught');
          must(vanR, '00F 白车开过');
          note({ vanPassed: true, attempt });
          await mustWalk(15.0, 20.0, { run: true });
          await mustWalk(18.0, 27.8, { run: true });
          await keyShot('00F 围栏网片');
          // 网片瞄准站位（after3c full/outside 实测卡死）：站在 z≈27.6 时若相机被身后
          // 叶丛逼近塌陷（camCur→0.45、camLift≈0.9），updateCamera 的 camLift 分支把
          // 实际朝向 slerp 到「人前方 0.67m、y≈0.7」的俯看点，准星与网片点 (18,0.5,30)
          // 夹角 ≈0.40 rad > cone 0.22，aimAt 怎么设 yaw/pitch 都进不了候选；同站位
          // 重试是确定性失败（3 次各烧 ~117s 墙钟、cand 全 null）。corridor/trial/
          // skipcine 相机没塌陷、到达即 cand=flap。解法是换站位不是等：贴近网片站
          // (18,29.1)，网片点落到俯看射线附近，塌陷/正常相机夹角都 <0.12（数值验算
          // camCur 0.45–2.9 全过）；flapSolid 在 z=29.94，站 29.1 不撞、latch 前
          // 钻网触发（z>29）也不会提前（phaseFence 先等 flapLatched）。
          const flapStances = [[18, 27.8], [18, 29.1], [17.4, 29.15], [18.6, 29.15]];
          let latched = false;
          for (let tries = 1; tries <= flapStances.length && !latched; tries++) {
            if ((await snap()).W.flapLatched) { latched = true; break; }
            if (tries > 1) {
              const [sx, sz] = flapStances[tries - 1];
              const res = await walkTo(sx, sz, { tol: 0.25 });
              note({ flapStance: [sx, sz], res, state: H.summary(await snap()) });
            }
            const aimF = await aimAt(x => [18, 0.5, (x.fenceZ ?? 30) + Math.sin(x.W.flap) * 0.6], 'flap',
              { label: '00F 瞄网片', game: 1.4, wallCap: 50000 });
            if (!aimF.ok) { note({ flapTry: tries, aimFail: aimF.cand }); continue; }
            // 按住顶到 flap>0.78 自动 latch（onHold: flap += dt*(0.5+charge)）
            const hold = await pressHold({ label: '00F 顶网片', expectCand: 'flap', game: 4,
              until: x => x.W.flapLatched,
              mid: { when: x => x.W.flap > 0.4, shot: '00F 网片顶起' } });
            latched = hold.ok || (await snap()).W.flapLatched;
            note({ flapTry: tries, flap: hold.s && hold.s.W.flap, latched });
            if (!latched) await waitState('00F 网片落回', x => x && x.W.flap < 0.1, { game: 4, expect: false });
          }
          if (!latched) throw new Abort(`00F 网片 ${flapStances.length} 个站位未 latch`);
          await keyShot('00F 网片latch');
          // 走到网前触发钻网过场（z>fenceZ-1 且 |x-18|<1.1），过场中拍钻网，再等 00G
          let crawlShot = false;
          await mustWalk(18.0, 29.6, { tol: 0.25, stopWhen: s => s.phase === '00G' || s.inCine });
          must(await waitState('00F 钻网进 00G', s => s && s.phase === '00G', {
            game: 20,
            onPoll: async s => { if (s && !crawlShot && s.inCine) { crawlShot = true; await keyShot('00F 钻网', s); } },
          }), '00G 到达');
          doneF = true;
        } catch (e) {
          const s = await snap();
          if (attempt === 1 && s && (s.caught || /caught/.test(e.message))) {
            note({ retry00F: e.message, state: H.summary(s) });
            must(await waitState('00F 检查点恢复', x => x && x.phase === '00F' && !x.caught && x.pos && x.pos[2] < 14,
              { game: 30 }), '00F 检查点恢复');
            continue;
          }
          throw e;
        }
      }
    }
    // ---------------------------------------------------------------- 00G 跑下坡 → 00H 伏击 → 涵洞
    if (['intro', 'trial', 'corridor', 'outside', 'slope'].includes(from)) {
      mark('00G 跑下坡 · 涵洞');
      must(await waitPhase('00G', 20), '00G 到达');
      await keyShot('00G 网外');
      let slopeShot = false;
      // 00G→00H 触发是 eleven.pos.z > 36（phaseRun 的 until）。旧脚本 walkTo 目标
      // 正好压在触发线上 (18.6,36)、tol 默认 0.35：corridor/trial 到达判定在
      // z=35.71 就停、松键后只漂到 35.90，差 0.1m 没过线，随后 waitPhase 原地
      // 等满 15 游戏秒报 stuck（after3c 实测）；slope 到达 z=35.84、漂移过线才过。
      // 目标改到线外 36.9（tol 0.35 到达时 z≥36.55 必已过线），stopWhen 00H
      // 提前停；万一仍没触发再往下走一截重试，不原地干等。
      for (let k = 0; k < 3; k++) {
        await mustWalk(18.6, 36.9 + k * 0.9, { run: true, stopWhen: s => s.phase === '00H',
          onPoll: async s => { if (s && !slopeShot && s.pos && s.pos[2] >= 34.5) { slopeShot = true; await keyShot('00G 跑下树坡', s); } } });
        const s = await snap();
        if (s && s.phase === '00H') break;
        note({ slopeRetry: k, phase: s && s.phase, pos: s && s.pos });
      }
      if (!slopeShot) await keyShot('00G 跑下树坡');
      // z>36 进 00H 公路伏击：不掀翻 4 辆车走不到涵洞（旧脚本在这里 walkTo 卡死级联）。
      mark('00H 掀车 · 涵洞');
      let doneH = false;
      for (let attempt = 1; attempt <= 2 && !doneH; attempt++) {
        try {
          must(await waitPhase('00H', 15), '00H 到达');
          if (attempt === 1) {
            const cine = await waitState('00H 伏击过场', s => s && s.phase === '00H' && s.inCine,
              { game: 4, expect: false });
            if (cine.ok) await keyShot('00G 涵洞方向 · 伏击过场', cine.s);
          }
          must(await waitState('00H 可用念力', s => s && s.phase === '00H' && s.tk.allowed && !s.inCine,
            { game: 20 }), '00H 可用念力');
          await keyShot('00H 车队堵路');
          for (let guard = 0; guard < 12; guard++) {
            const s = await snap();
            if (s.W.ambN && s.W.ambFlipped >= s.W.ambN) break;
            if (s.caught) throw new Abort('00H 被截住');
            const vans = (s.amb || []).filter(v => ['drive', 'stop', 'creep'].includes(v.mode));
            if (!vans.length) {   // 车还在开进来/飞着，等状态变化
              await waitState('00H 等车到位', x => x && ((x.amb || []).some(v => ['drive', 'stop', 'creep'].includes(v.mode))
                || (x.W.ambN && x.W.ambFlipped >= x.W.ambN)), { game: 10, expect: false });
              continue;
            }
            vans.sort((a, b) => Math.hypot(a.c[0] - s.pos[0], a.c[2] - s.pos[2])
              - Math.hypot(b.c[0] - s.pos[0], b.c[2] - s.pos[2]));
            const v = vans[0];
            const aim = await aimAt(x => { const a = (x.amb || []).find(q => q.i === v.i); return a ? a.c : v.c; },
              'van_' + v.i, { label: `00H 瞄车${v.i}`, game: 3 });
            if (!aim.ok) { note({ ambAimFail: v.i, cand: aim.cand }); continue; }
            // 蓄满再松（c<0.4 车砸回地上接着开）；holdCharge 到 0.95
            const before = (await snap()).W.ambFlipped;
            const holdV = await holdCharge(0.95, { label: `00H 掀车${v.i}`, expectCand: 'van_' + v.i,
              mid: { when: x => x.tk.charge >= 0.5, shot: '00H 举车蓄力' } });
            if (!holdV.ok) { note({ ambVan: v.i, holdFail: holdV.reason }); continue; }
            const r = await waitState(`00H 车${v.i}掀翻`, x => x && (x.W.ambFlipped > before || x.caught),
              { game: 8, expect: false });
            if (r.s && r.s.caught) throw new Abort('00H 被截住 caught');
            note({ ambVan: v.i, flipped: r.s && r.s.W.ambFlipped, ok: r.ok, state: H.summary(r.s) });
          }
          const s2 = await snap();
          if (!s2.W.ambN || s2.W.ambFlipped < s2.W.ambN)
            throw new Abort(`00H 只掀翻 ${s2.W.ambFlipped}/${s2.W.ambN}`);
          await keyShot('00H 车队掀翻');
          await mustWalk(19.5, 43, { run: true });
          await mustWalk(20.0, 47.6, { run: true });
          await keyShot('00G 涵洞口');
          await mustWalk(20.0, 49.3, { run: true, tol: 0.3, stopWhen: s => s.phase === 'end' });
          doneH = true;
        } catch (e) {
          const s = await snap();
          if (attempt === 1 && s && (s.caught || /caught|被截住/.test(e.message))) {
            note({ retry00H: e.message, state: H.summary(s) });
            must(await waitState('00H 检查点恢复', x => x && x.phase === '00H' && !x.caught && x.tk.allowed,
              { game: 40 }), '00H 检查点恢复');
            continue;
          }
          throw e;
        }
      }
      mark('片尾 → 第一章');
      const end = await waitPhase('end', 15, { expect: false });
      if (end.ok) await keyShot('end 涵洞管口', end.s);
      // end 过场约 20 游戏秒后 finish() 删掉 __pro 交回主世界
      const fin = await waitState('序章结束交回主世界', s => !s, { game: 45, expect: false });
      if (!fin.ok) note({ bug: 'prologue never finished / handed over', state: H.summary(fin.s) });
      else note({ finished: true, rate: H.rate(), wallSecs: +H.wall().toFixed(1) });
      await T.shot('序章结束后');
      note({ back: await T.ev('({ hero: window.__game.actor && window.__game.actor.hero, done: [...window.__game.story.done], tex: window.__game.renderer.info.memory.textures, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null })').catch(e => ({ err: e.message })) });
    }
  } catch (e) {
    if (e instanceof Abort) {
      const s = await snap();
      note({ aborted: e.message, state: H.summary(s), rate: H.rate(), wallSecs: +H.wall().toFixed(1) });
      await T.shot('abort ' + e.message.slice(0, 40)).catch(() => {});
    } else throw e;
  }
};
