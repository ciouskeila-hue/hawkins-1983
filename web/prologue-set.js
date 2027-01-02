// prologue-set.js — 序章（m00）的场景：霍金斯国家实验室观察层 + 西南围栏 + 公路涵洞。
//
//   试验室（带观察玻璃）→ 控制室（玻璃后面：技师、CRT、开盘录音机、示波器）
//   → 转运走廊（布柜凹位）→ 丁字口：北去反锁的观察房（押送路线）/ 南去洗衣侧廊
//   → 维修门（门内支杆 + 地面停靠槽）→ 室外水泥坡 → 服务车道、探照灯
//   → 西南围栏（下半截脱开的网片）→ 树坡 → 公路涵洞。
//
// 所有贴图都是程序画的（1983 年政府实验室：奶白瓷砖墙、灰绿色油毡地、吸音天花
// 和格栅灯盘、手写标牌），法线也从高度图算出来，没有外部贴图依赖。
// 坐标：米，x 向东，z 向南，y 向上。室内地面 y = 0。
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { addSway, swayTick } from './env-sway.js';   // batch2：树坡风摆
import { mergeGeometries } from './vendor/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from './vendor/addons/environments/RoomEnvironment.js';
import { propMaterials, labifyProps, crtMonitor, reelDeck, rackPanel, cable, deskClutter, wearTextures } from './prologue-props.js';
// bugfix1：序章白车 / 伏击车换真模型（Tripo 1983 van-1983_30k）。模块载入时开始下载、不 await（不阻塞序章）；到了由 swapVan83 换掉程序化车身，失败就留程序化车
const VAN83 = new GLTFLoader().loadAsync('./assets/models/vehicles/van-1983_30k.glb').then(g => g.scene).catch(e => { console.warn('van-1983 load failed', e); return null; });
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const TAU = Math.PI * 2;
const BEVEL = !(typeof location !== 'undefined' && /nobevel/.test(location.search));
const rnd = (() => { let s = 1983; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
// 新版贴图改用自己的随机数后，把模块 rnd 空转到和旧版一样的位置：后面靠 rnd 定尺寸的静态网格（布草堆等）不变 → 光照贴图哈希不变
const rndBurn = n => { for (let i = 0; i < n; i++) rnd(); };

// ---------------------------------------------------------------- 室外：湿地面（水洼 + 灯的拉长倒影）
// 共享的“室外灯表”：8 盏（壁灯 / 探照灯 / 雨棚灯 / 车灯），prologue.js 每帧填。雨丝、湿地面、水沟都读它。
//   uWL[i] = (位置, 亮度)  uWC[i] = 颜色  uWD[i] = (朝向, 聚光的 cos 截止；0 = 全向)
export function makeWetLights() {
  return {
    uWL: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uWC: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
    uWD: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uWT: { value: 0 },
  };
}
const WET_HEAD = /* glsl */`
varying vec3 vWetP;
uniform vec4 uWL[8]; uniform vec3 uWC[8]; uniform vec4 uWD[8]; uniform float uWT; uniform vec4 uWet; uniform vec2 uWZ; uniform float uMacro;
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(wHash(i), wHash(i + vec2(1., 0.)), f.x), mix(wHash(i + vec2(0., 1.)), wHash(i + vec2(1., 1.)), f.x), f.y); }
float wetPud(vec3 p){
  float amt = uWet.y * mix(1., uWZ.y, smoothstep(uWZ.x, uWZ.x + 2.5, p.z));
  if (amt <= 0.) return 0.;
  vec2 q = p.xz * uWet.z;
  float n = wNoise(q) * 0.6 + wNoise(q * 2.7 + 3.1) * 0.3 + wNoise(q * 7.3 + 1.7) * 0.1;
  return smoothstep(1. - amt, 1. - amt + 0.07, n);
}
vec3 wetGlint(vec3 p, float pud){
  vec3 V = normalize(cameraPosition - p);
  vec3 R = vec3(-V.x, V.y, -V.z);
  vec2 hz = normalize(V.xz + 1e-5); vec3 sd = vec3(-hz.y, 0., hz.x);
  float k = uWet.w * mix(0.3 * uWet.x, 1., pud);
  float rip = 0.78 + 0.22 * sin(p.x * 31. + uWT * 7.) * sin(p.z * 27. - uWT * 5.3);
  float sx = mix(260., 1500., pud), sy = mix(4., 16., pud);
  vec3 g = vec3(0.);
  for (int i = 0; i < 8; i++) {
    vec4 L = uWL[i]; if (L.w <= 0.) continue;
    vec3 dl = L.xyz - p; float d2 = dot(dl, dl); vec3 ld = dl * inversesqrt(d2);
    vec3 dd = R - ld; float ds = dot(dd, sd); float dv = length(dd - ds * sd);
    float sp = uWD[i].w > 0. ? smoothstep(uWD[i].w, uWD[i].w + 0.1, dot(-ld, uWD[i].xyz)) : 1.;
    g += uWC[i] * (L.w * sp * exp(-ds * ds * sx - dv * dv * sy) / (1. + d2 * 0.008));
  }
  return g * k * rip;
}`;
// 给 MeshStandardMaterial 打补丁：湿（变暗、变光滑）+ 程序水洼（几乎镜面）+ 灯在湿面上的竖向拉长倒影
export function wetify(mat, WL, { wet = 1, pud = 0.4, pudScale = 0.35, glint = 1, zFade = 1e4, zK = 1, macro = 0.35 } = {}) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, WL, { uWet: { value: new THREE.Vector4(wet, pud, pudScale, glint) }, uWZ: { value: new THREE.Vector2(zFade, zK) }, uMacro: { value: macro } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWetP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWetP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WET_HEAD)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // 四轮B：大尺度色块（苔绿/泥褐/明暗斑，周期 9–40 m 与 4.6 m 贴图平铺错开）+ 近距颗粒，打破地面重复感
        float wMac = wNoise(vWetP.xz * 0.045 + 7.3) * 0.55
          + wNoise(vec2(vWetP.x * 0.11 + vWetP.z * 0.05, vWetP.z * 0.11 - vWetP.x * 0.05) + 2.7) * 0.3
          + wNoise(vWetP.xz * 0.55) * 0.15;
        diffuseColor.rgb *= mix(1., 0.66 + 0.68 * wMac, uMacro);
        float wMoss = smoothstep(0.55, 0.82, wNoise(vWetP.xz * 0.03 + 13.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 1.04, 0.78), wMoss * 0.38 * uMacro);
        float wMud = smoothstep(0.6, 0.86, wNoise(vWetP.xz * 0.025 + 4.4));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 0.93, 0.8), wMud * 0.34 * uMacro);
        diffuseColor.rgb *= mix(1., 0.88 + 0.24 * wNoise(vWetP.xz * 9.0), uMacro * 0.7);
        float wPud = wetPud(vWetP);
        diffuseColor.rgb *= mix(1. - 0.4 * uWet.x, 0.32, wPud);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor * mix(1., 0.55, uWet.x), 0.08, wPud);')
      .replace('#include <opaque_fragment>', 'outgoingLight += wetGlint(vWetP, wPud);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'wet2';
  return mat;
}


// ---------------------------------------------------------------- 四轮B：树冠体积层
// 近看卡片感的根子：GLB 叶卡是平面 + 统一色乘 + emissive 平托。修法三件套（全 instanced、零新贴图文件）：
//   ① 叶卡/替身 shader 分级：顶亮底暗、内芯暗外缘亮、噪声色斑、黄绿斑块、alpha 噪声侵蚀（硬边变碎边）
//   ② 叶卡后面塞一团多瓣位移的叶簇体积（alpha 叶簇纹理掏洞），填缝隙、给深度视差，近树才画（进 LOD 的 full 组）
//   ③ 程序化枝干骨架（主干分叉进冠层 + 根盘），叶卡稀疏处能读出树枝结构
let _leafClusterTex = null;
export function leafClusterTexture() {
  if (_leafClusterTex) return _leafClusterTex;
  const S = 256, c = canvas(S), g = c.getContext('2d'), R = lrng(19831106);
  g.clearRect(0, 0, S, S);
  // 先铺一层暗底叶影（不全透明，洞只留小缝），再叠三层由暗到亮的小叶椭圆
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${16 + R() * 14 | 0},${26 + R() * 16 | 0},${16 + R() * 12 | 0},.92)`;
    g.beginPath(); g.ellipse(R() * S, R() * S, 14 + R() * 26, 10 + R() * 18, R() * TAU, 0, TAU); g.fill();
  }
  for (const [n, r0, g0, b0, a] of [[700, 26, 44, 26, .95], [520, 38, 62, 34, .95], [260, 56, 82, 44, .9]]) {
    for (let i = 0; i < n; i++) {
      g.save(); g.translate(R() * S, R() * S); g.rotate(R() * TAU);
      g.fillStyle = `rgba(${r0 + R() * 26 | 0},${g0 + R() * 30 | 0},${b0 + R() * 20 | 0},${a})`;
      g.beginPath(); g.ellipse(0, 0, 3.5 + R() * 6.5, 1.8 + R() * 3.4, 0, 0, TAU); g.fill(); g.restore();
    }
  }
  // 掏洞：擦出不规则小缝，体积团不像实心球
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 240; i++) { g.beginPath(); g.ellipse(R() * S, R() * S, 2 + R() * 7, 1.5 + R() * 5, R() * TAU, 0, TAU); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  _leafClusterTex = tex(c); _leafClusterTex.wrapS = _leafClusterTex.wrapT = THREE.RepeatWrapping;
  return _leafClusterTex;
}
// 多瓣叶簇体积：中心/半径在调用方坐标系（树 = 归一化树高空间，灌木 = 单位空间）。
// 每瓣二十面体按方向噪声位移（剪影不规则），顶点色顶亮底暗 + 逐瓣色差，UV 放大让叶簇纹理碎。
export function canopyPuffGeometry(cx, cy, cz, rx, ry, rz, { lobes = 8, detail = 1, seed = 7 } = {}) {
  const R = lrng(seed * 7919 + 13), parts = [];
  const lobeAt = [[0, 0.12, 0, 0.78], [0.55, 0.3, 0.2, 0.55], [-0.55, 0.26, -0.15, 0.58], [0.2, 0.62, -0.3, 0.52],
    [-0.25, 0.58, 0.35, 0.5], [0.62, -0.18, -0.35, 0.48], [-0.6, -0.12, 0.4, 0.5], [0.05, -0.3, 0.55, 0.46],
    [-0.1, -0.34, -0.5, 0.44], [0.35, 0.05, 0.6, 0.42]];
  for (let li = 0; li < Math.min(lobes, lobeAt.length); li++) {
    const [ox, oy, oz, os] = lobeAt[li];
    const g = new THREE.IcosahedronGeometry(1, detail);
    const pos = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(pos.count * 3);
    const ph = R() * TAU, tint = 0.85 + R() * 0.35, warm = R() * 0.14;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), L = Math.hypot(x, y, z) || 1;
      const d = 1 + 0.24 * Math.sin(x / L * 4.1 + ph) * Math.sin(y / L * 3.3 + ph * 1.7) + 0.13 * Math.sin(z / L * 6.7 + ph * 0.6);
      const px = cx + (ox + x / L * d * os) * rx, py = cy + (oy + y / L * d * os) * ry, pz = cz + (oz + z / L * d * os) * rz;
      pos.setXYZ(i, px, py, pz);
      uv.setXY(i, uv.getX(i) * 2.6 + li * 0.37, uv.getY(i) * 2.6 + li * 0.61);
      const hK = THREE.MathUtils.clamp((py - (cy - ry)) / (2 * ry), 0, 1);          // 顶亮底暗
      const v = (0.34 + 0.72 * hK * hK) * tint;
      col.set([v * (0.88 + warm), v, v * (0.82 - warm * 0.4)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts, false);
}
// 枝干骨架：根盘 5 根 + 主干上段分叉 6–7 根伸进冠层（归一化树高空间，y 0..1）
export function branchSkeletonGeometry(cx, cz, topY, spread, seed = 3) {
  const R = lrng(seed * 104729 + 5), parts = [];
  const limb = (a, b, r0, r1) => {
    const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z); parts.push(g);
  };
  for (let i = 0; i < 5; i++) {   // 根盘
    const a = i / 5 * TAU + R() * 0.6;
    limb(new THREE.Vector3(cx, 0.055, cz), new THREE.Vector3(cx + Math.cos(a) * spread * 0.34, -0.01, cz + Math.sin(a) * spread * 0.34), 0.016, 0.006);
  }
  const forkY = Math.max(0.24, topY - 0.34);
  limb(new THREE.Vector3(cx, 0.02, cz), new THREE.Vector3(cx, forkY + 0.1, cz), 0.03, 0.017);   // 主干补强（GLB 树干偏细处）
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU + R() * 0.7, rr = spread * (0.55 + R() * 0.5);
    const mid = new THREE.Vector3(cx + Math.cos(a) * rr * 0.45, forkY + (topY - forkY) * (0.35 + R() * 0.25), cz + Math.sin(a) * rr * 0.45);
    const tip = new THREE.Vector3(cx + Math.cos(a) * rr, topY - R() * 0.16, cz + Math.sin(a) * rr);
    limb(new THREE.Vector3(cx, forkY, cz), mid, 0.014, 0.008);
    limb(mid, tip, 0.008, 0.003);
  }
  return mergeGeometries(parts, false);
}
// 叶卡/替身/体积团共用的冠层分级（须在 addSway 之前调，addSway 会保留这层 onBeforeCompile）
// 四轮回归修复：体积团 userData.noCam 不进相机射线、且叶簇纹理近不透明，相机埋进冠层时
// 整屏大绿片糊脸（00G 出生点 slope-001、00F 网片多路同类）。移单棵树治不了相机路径，
// 改近镜头淡出：离相机 1.35 m 内 alpha 全侵蚀、2.7 m 外全保留，中间平方曲线碎边过渡。
// 叶卡/体积团/灌木/替身共用本函数，一处覆盖；替身在 17 m 外不受影响，阴影深度材质不动。
export function canopyGrade(mat, { grad = 1, y0 = 0, y1 = 1 } = {}) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCanP; varying vec3 vCanW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCanP = position;
        #ifdef USE_INSTANCING
          vCanW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vCanW = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCanP; varying vec3 vCanW;
        float canHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float canNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(canHash(i), canHash(i + vec2(1., 0.)), f.x), mix(canHash(i + vec2(0., 1.)), canHash(i + vec2(1., 1.)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float canY = clamp((vCanP.y - (${y0.toFixed(3)})) / (${(y1 - y0).toFixed(3)}), 0., 1.);
        float canR = clamp(length(vCanP.xz) * 1.55, 0., 1.);
        float canN = canNoise(vCanP.xz * 15. + vCanP.y * 9.) * 0.65 + canNoise(vCanP.xy * 26. - vCanP.z * 19.) * 0.35;
        float canK = mix(1., mix(0.5, 1.24, smoothstep(0.12, 0.96, canY)) * mix(0.6, 1.06, canR) * (0.8 + 0.4 * canN), ${grad.toFixed(2)});
        diffuseColor.rgb *= canK;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.94, 1.07, 0.86), canN * 0.45 * ${grad.toFixed(2)});
        diffuseColor.a *= 0.84 + 0.3 * canNoise(vCanP.xy * 23. + vCanP.z * 17.);
        float canNear = smoothstep(1.35, 2.7, distance(vCanW, cameraPosition));
        diffuseColor.a *= canNear * canNear;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= canK;');
  };
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : 'can') + '|canopy-nearfade' + grad + '/' + y0.toFixed(2) + '/' + y1.toFixed(2); };
  mat.needsUpdate = true;
  return mat;
}
// 树干分级：纵向裂纹明暗 + 基部青苔（归一化 y）
export function barkGrade(mat) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCanP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCanP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCanP;
        float canHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float canNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(canHash(i), canHash(i + vec2(1., 0.)), f.x), mix(canHash(i + vec2(0., 1.)), canHash(i + vec2(1., 1.)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float bkA = atan(vCanP.z, vCanP.x);
        float bkF = canNoise(vec2(bkA * 5.5, vCanP.y * 2.6)) * 0.6 + canNoise(vec2(bkA * 14., vCanP.y * 7.)) * 0.4;
        diffuseColor.rgb *= 0.62 + 0.62 * bkF;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 1.05, 0.66), (1. - smoothstep(0.02, 0.2, vCanP.y)) * 0.4 * bkF);`);
  };
  mat.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : 'bark') + '|barkgrade'; };
  mat.needsUpdate = true;
  return mat;
}

// ---------------------------------------------------------------- textures
export function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
// 局部随机数：新加的贴图细节用它，不打乱全局 rnd（后面树 / 布景的摆放都靠那个序列）
export function lrng(s) { return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
export function tex(c, rep = [1, 1], srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 16;   // 三轮：斜看地面不糊
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 高度图（灰度 canvas）→ 法线贴图
export function normalFrom(hc, strength = 2) {
  const w = hc.width, h = hc.height;
  const src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), og = out.getContext('2d'), img = og.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  og.putImageData(img, 0, 0);
  return out;
}
export function speckle(g, w, h, n, a, col = '0,0,0', rmax = 1.4, R = rnd) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${col},${a * R()})`;
    g.beginPath(); g.arc(R() * w, R() * h, 0.3 + R() * rmax, 0, TAU); g.fill();
  }
}
export function grime(g, w, h, a = 0.12, R = rnd) {
  for (let i = 0; i < 26; i++) {
    const x = R() * w, y = R() * h, r = 20 + R() * w * 0.25;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(60,55,40,${a * R()})`); gr.addColorStop(1, 'rgba(60,55,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
}

// 墙：上半截刷漆的煤渣砖（奶白），下半截一圈灰绿色墙裙，中间一道深色腰线
function labWallTextures() {
  // 三轮：512→1024，近看墙面不糊（绘制全是 S 相对坐标）
  const S = 1024, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d'), r2 = lrng(4127);
  g.fillStyle = '#665f4f';   /* 二轮：灰缝压到深褐灰，砌块格子一眼读得出来 */ g.fillRect(0, 0, S, S);                      // 灰缝压深一档（审计）
  hg.fillStyle = '#5c5c5c'; hg.fillRect(0, 0, S, S);
  const bw = S / 5, bh = S / 10;                              // 32×16 cm 砌块（一张图 = 1.6 m × 1.6 m）
  for (let row = 0; row < 10; row++) for (let col = -1; col < 6; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh;
    const v = 174 + r2() * 44 - (r2() < 0.15 ? 34 : 0), tint = (r2() - 0.5) * 20;   // 二轮：逐块色差 18→44、暗块 5%→15% 且更暗，带冷暖偏色
    g.fillStyle = `rgb(${(v - 8 + tint) | 0},${(v - 2) | 0},${(v - 20 - tint) | 0})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    g.fillStyle = 'rgba(45,40,28,.42)'; g.fillRect(x + 2, y + 2, bw - 4, 2.5);            // 上沿阴影加深
    g.fillStyle = 'rgba(255,252,240,.24)'; g.fillRect(x + 2, y + bh - 4.5, bw - 4, 2);   // 下沿亮边
    g.fillStyle = 'rgba(58,52,38,.20)'; g.fillRect(x + 2, y + bh - 9, bw - 4, 4.5);      // 砖下沿积灰带
    if (r2() < 0.3) { g.fillStyle = `rgba(88,92,70,${0.10 + r2() * 0.16})`; g.fillRect(x + 4 + r2() * bw * 0.5, y + 3, 8 + r2() * 30, bh - 6); }   // 霉绿渗色
    hg.fillStyle = '#c9c9c9'; hg.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    hg.fillStyle = '#e6e6e6'; hg.fillRect(x + 5, y + 5, bw - 10, bh - 10);
  }
  // 滚筒橘皮纹：很细的明暗颗粒（颜色 + 法线都有一点）
  for (let i = 0; i < 36000; i++) { const x = r2() * S, y = r2() * S, l = r2() < 0.5; g.fillStyle = l ? 'rgba(255,253,245,.05)' : 'rgba(90,82,62,.05)'; g.fillRect(x, y, 2.2, 2.2); hg.fillStyle = l ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.14)'; hg.fillRect(x, y, 2.2, 2.2); }
  // 竖向滚筒道：极淡的宽条（漆厚薄不匀）
  for (let i = 0; i < 10; i++) { const x = r2() * S, w = 20 + r2() * 40; g.fillStyle = `rgba(${r2() < 0.5 ? '255,250,235' : '120,110,85'},${0.015 + r2() * 0.02})`; g.fillRect(x, 0, w, S); }
  speckle(g, S, S, 1200, 0.06, '90,80,60', 1);
  grime(g, S, S, 0.05);
  // 轻微污渍：几道很淡的水渍 + 两三块手摸 / 碰蹭的灰印
  for (let i = 0; i < 8; i++) { const x = r2() * S, y0 = r2() * S * 0.7, L = 50 + r2() * 140, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(120,100,60,0)'); gr.addColorStop(0.25, `rgba(120,100,60,${0.03 + r2() * 0.05})`); gr.addColorStop(1, 'rgba(120,100,60,0)'); g.fillStyle = gr; g.fillRect(x, y0, 2 + r2() * 5, L); }
  for (let i = 0; i < 3; i++) { const x = r2() * S, y = S * (0.55 + r2() * 0.4), r = 18 + r2() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(80,72,55,.06)'); gr.addColorStop(1, 'rgba(80,72,55,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  // 二轮：裂纹 / 崩角 / 大片水痕 / 手摸灰印（全走私有 r2，不动模块 rnd 序列）
  g.lineCap = 'round';
  for (let i = 0; i < 14; i++) { let x = r2() * S, y = r2() * S * 0.5; g.strokeStyle = `rgba(52,48,38,${0.35 + r2() * 0.3})`; g.lineWidth = 1 + r2(); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r2() - 0.5) * 36; y += 14 + r2() * 30; g.lineTo(x, y); } g.stroke(); }
  for (let i = 0; i < 60; i++) { const x = r2() * S, y = r2() * S; g.fillStyle = `rgba(66,60,46,${0.25 + r2() * 0.35})`; g.beginPath(); g.arc(x, y, 1.5 + r2() * 4.5, 0, TAU); g.fill(); g.fillStyle = 'rgba(240,236,220,.20)'; g.fillRect(x - 3, y + 2, 6, 1.2); }
  for (let i = 0; i < 12; i++) { const x = r2() * S, y0 = r2() * S * 0.4, L = 120 + r2() * 260, w = 6 + r2() * 22, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, `rgba(96,78,44,${0.16 + r2() * 0.14})`); gr.addColorStop(1, 'rgba(96,78,44,0)'); g.fillStyle = gr; g.fillRect(x, y0, w, L); }
  for (let i = 0; i < 10; i++) { const x = r2() * S, y = S * (0.45 + r2() * 0.5), r = 26 + r2() * 55, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(62,58,44,${0.10 + r2() * 0.12})`); gr.addColorStop(1, 'rgba(62,58,44,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  rndBurn(28152 - 4904);                                      // 旧版 wallTextures 用掉 28152 次 rnd，新版 4904 次
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.9), [1, 1], false) };
}
export function wallTextures(lab = false) {
  if (lab) return labWallTextures();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const S = 512, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = '#b6af9c'; g.fillRect(0, 0, S, S);                      // 砖缝灰浆（比砖面深，凹进去）
  hg.fillStyle = '#8a8a8a'; hg.fillRect(0, 0, S, S);
  const bw = 128, bh = 64;                                    // 40×20 cm 砌块（一张图 = 1.6 m 宽 × 3.2 m 高 ÷ 2）
  for (let row = 0; row < S / bh; row++) for (let col = -1; col < S / bw + 1; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh;
    const v = 222 + rnd() * 12;
    g.fillStyle = `rgb(${v},${v - 5},${v - 20})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    g.fillStyle = 'rgba(80,70,50,.10)'; g.fillRect(x + 2, y + bh - 6, bw - 4, 4);          // 砖下沿积灰
    hg.fillStyle = '#c6c6c6'; hg.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    hg.fillStyle = '#dadada'; hg.fillRect(x + 5, y + 5, bw - 10, bh - 10);              // 砖面边缘倒圆
  }
  speckle(g, S, S, 3000, 0.1, '90,80,60');
  speckle(hg, S, S, 4000, 0.25, '255,255,255', 1.2);
  grime(g, S, S, 0.08);
  // 水渍：从砖缝往下淌的黄褐色竖条
  { const r2 = lrng(5521);
    for (let i = 0; i < 16; i++) { const x = r2() * S, y0 = r2() * S * 0.7, L = 60 + r2() * 180, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(120,100,60,0)'); gr.addColorStop(0.25, `rgba(120,100,60,${0.06 + r2() * 0.08})`); gr.addColorStop(1, 'rgba(120,100,60,0)'); g.fillStyle = gr; g.fillRect(x, y0, 2 + r2() * 7, L); } }
  return { map: tex(c), normalMap: tex(normalFrom(hc, 3), [1, 1], false) };
}
function labWainscotTexture() {
  const W = 256, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d'), r2 = lrng(7331);
  g.fillStyle = '#55665a'; g.fillRect(0, 0, W, Hh);   // 二轮：墙裙压深压饱和，和上半奶白墙拉开明度
  // 墙裙也是刷了漆的砌块：淡淡的砖缝（32×16 cm，和上面奶白墙的砖缝对得上），高光漆比上半墙亮一点
  g.fillStyle = 'rgba(14,22,18,.62)';   // 二轮：墙裙砖缝压黑加宽
  const rowH = Hh * 0.16 / 1.05, colW = W * 0.32 / 1.6;
  for (let k = 0; k * rowH < Hh + rowH; k++) for (let x = -colW; x < W + colW; x += colW) {   // 二轮：逐块色差（砖缝随后盖上）
    const v = (r2() - 0.5) * 34 - (r2() < 0.16 ? 22 : 0);
    g.fillStyle = `rgba(${86 + v | 0},${104 + v | 0},${92 + v | 0},.85)`;
    g.fillRect(x + (k % 2) * colW / 2, Hh - (k + 1) * rowH, colW, rowH);
  }
  g.fillStyle = 'rgba(14,22,18,.62)';
  for (let k = 0; k * rowH < Hh; k++) { const y = Hh - k * rowH; g.fillRect(0, y - 1.5, W, 3); for (let x = (k % 2) * colW / 2; x < W; x += colW) g.fillRect(x - 1.2, y - rowH, 2.6, rowH); }
  g.fillStyle = 'rgba(215,235,222,.20)';
  for (let k = 0; k * rowH < Hh; k++) g.fillRect(0, Hh - k * rowH, W, 0.8);              // 灰缝下沿一丝反光
  speckle(g, W, Hh, 600, 0.10, '20,30,25');
  // 底部：积灰 + 一圈鞋蹭的黑印
  { const gr = g.createLinearGradient(0, Hh, 0, Hh - 26); gr.addColorStop(0, 'rgba(40,42,30,.35)'); gr.addColorStop(1, 'rgba(40,42,30,0)'); g.fillStyle = gr; g.fillRect(0, Hh - 26, W, 26); }
  g.lineCap = 'round';
  for (let i = 0; i < 64; i++) { const x = r2() * W, y = Hh - 3 - r2() * 34, L = 4 + r2() * 22; g.strokeStyle = `rgba(12,12,10,${0.22 + r2() * 0.38})`; g.lineWidth = 1 + r2() * 2.6;   /* 二轮：鞋蹭黑印加密加粗 */ g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (r2() - 0.5) * 3); g.stroke(); }
  // 腰线下面往下淌的水渍
  for (let i = 0; i < 6; i++) { const x = r2() * W, L = 20 + r2() * 60, gr = g.createLinearGradient(0, 6, 0, 6 + L); gr.addColorStop(0, 'rgba(60,55,30,.18)'); gr.addColorStop(1, 'rgba(60,55,30,0)'); g.fillStyle = gr; g.fillRect(x, 6, 1.5 + r2() * 4, L); }
  // 腰线 + 一道高光 + 压出来的阴影：墙裙和奶白墙之间的过渡
  g.fillStyle = '#3c4a45'; g.fillRect(0, 0, W, 5);
  g.fillStyle = 'rgba(220,235,225,.18)'; g.fillRect(0, 5, W, 1);
  { const gr = g.createLinearGradient(0, 6, 0, 16); gr.addColorStop(0, 'rgba(10,15,12,.28)'); gr.addColorStop(1, 'rgba(10,15,12,0)'); g.fillStyle = gr; g.fillRect(0, 6, W, 10); }
  grime(g, W, Hh, 0.12);
  return tex(c);
}
export function wainscotTexture(lab = false) {
  if (lab) return labWainscotTexture();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const W = 256, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d'), r2 = lrng(7331);
  g.fillStyle = '#7f9488'; g.fillRect(0, 0, W, Hh);
  // 墙裙也是刷了漆的砌块：淡淡的砖缝（40×20 cm），和上面奶白墙的砖缝对得上
  g.fillStyle = 'rgba(25,35,30,.22)';
  const rowH = Hh * 0.2 / 1.05, colW = W * 0.4 / 1.6;
  for (let k = 0; k * rowH < Hh; k++) { const y = Hh - k * rowH; g.fillRect(0, y - 1, W, 1.2); for (let x = (k % 2) * colW / 2; x < W; x += colW) g.fillRect(x, y - rowH, 1.2, rowH); }
  speckle(g, W, Hh, 600, 0.12, '20,30,25');
  // 底部：积灰 + 一圈鞋蹭的黑印
  { const gr = g.createLinearGradient(0, Hh, 0, Hh - 26); gr.addColorStop(0, 'rgba(40,42,30,.35)'); gr.addColorStop(1, 'rgba(40,42,30,0)'); g.fillStyle = gr; g.fillRect(0, Hh - 26, W, 26); }
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const x = r2() * W, y = Hh - 3 - r2() * 18, L = 3 + r2() * 14; g.strokeStyle = `rgba(15,15,12,${0.12 + r2() * 0.25})`; g.lineWidth = 0.8 + r2() * 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (r2() - 0.5) * 3); g.stroke(); }
  // 腰线下面往下淌的水渍
  for (let i = 0; i < 6; i++) { const x = r2() * W, L = 20 + r2() * 60, gr = g.createLinearGradient(0, 6, 0, 6 + L); gr.addColorStop(0, 'rgba(60,55,30,.18)'); gr.addColorStop(1, 'rgba(60,55,30,0)'); g.fillStyle = gr; g.fillRect(x, 6, 1.5 + r2() * 4, L); }
  // 腰线 + 一道高光 + 压出来的阴影：墙裙和奶白墙之间的过渡
  g.fillStyle = '#3c4a45'; g.fillRect(0, 0, W, 5);
  g.fillStyle = 'rgba(220,235,225,.18)'; g.fillRect(0, 5, W, 1);
  { const gr = g.createLinearGradient(0, 6, 0, 16); gr.addColorStop(0, 'rgba(10,15,12,.28)'); gr.addColorStop(1, 'rgba(10,15,12,0)'); g.fillStyle = gr; g.fillRect(0, 6, W, 10); }
  grime(g, W, Hh, 0.12);
  return tex(c);
}
// 地：30 cm 灰绿 / 米灰两色油毡块，蜡面发亮，带鞋印擦痕
function labFloorTextures() {
  const S = 1024, c = canvas(S), g = c.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
  const n = 8, t = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y) % 2 === 0;
    const v = a ? [94, 108, 94] : [68, 84, 72];                        // 二轮：贴图本身再压暗约三成 + 两色差 10→26，斜看不再过曝成白瓷砖
    const j = (rnd() - 0.5) * 26;   // 二轮：逐块色差拉开（仍只调一次 rnd）                                     // 仍只调一次 rnd：模块随机数序列不变
    g.fillStyle = `rgb(${v[0] + j},${v[1] + j},${v[2] + j})`; g.fillRect(x * t, y * t, t, t);
    // 油毡里的碎花纹
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${a ? '120,125,110' : '205,210,195'},${0.22 * rnd()})`; g.fillRect(x * t + rnd() * t, y * t + rnd() * t, 2 + rnd() * 6, 1 + rnd() * 2); }
  }
  g.strokeStyle = 'rgba(22,28,22,.88)'; g.lineWidth = 3.2;   // 二轮：砖缝压黑加宽
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
  // 擦痕
  g.strokeStyle = 'rgba(40,40,35,.18)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  // 细划痕（亮 / 暗）+ 鞋跟黑印 + 走道磨亮的区域；划痕同时写进粗糙度
  const r2 = lrng(2903), scr = [];
  for (let i = 0; i < 160; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 46, bend = (r2() - 0.5) * 10; scr.push([x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, x + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + Math.sin(a) * L / 2 + Math.cos(a) * bend, r2() < 0.55]); }
  for (const [x0, y0, x1, y1, cx, cy, light] of scr) { g.strokeStyle = light ? 'rgba(235,240,228,.13)' : 'rgba(35,38,30,.16)'; g.lineWidth = light ? 0.9 : 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 28; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 3 + r2() * 9; g.strokeStyle = `rgba(12,12,10,${0.15 + r2() * 0.25})`; g.lineWidth = 1.5 + r2() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  for (let i = 0; i < 10; i++) { const x = r2() * S, y = r2() * S, r = 40 + r2() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(196,200,186,.10)'); gr.addColorStop(1, 'rgba(196,200,186,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  grime(g, S, S, 0.12);
  // 粗糙度：蜡面整体光亮，接缝和脏处更糙
  rg.fillStyle = '#8c8c8c'; rg.fillRect(0, 0, S, S);                   // 二轮：粗糙基底再抬高，蜡面不再整片镜面过曝
  for (let i = 0; i < 20; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 90; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(130,130,130,.35)'); gr.addColorStop(1, 'rgba(150,150,150,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.strokeStyle = '#c9c9c9'; rg.lineWidth = 5;
  for (let i = 0; i <= n; i++) { rg.beginPath(); rg.moveTo(i * t, 0); rg.lineTo(i * t, S); rg.stroke(); rg.beginPath(); rg.moveTo(0, i * t); rg.lineTo(S, i * t); rg.stroke(); }
  // 新打蜡的亮斑（更光滑 → 灯盘倒影更清楚），划痕处发乌
  for (let i = 0; i < 14; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 80, gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(58,58,58,.20)'); gr.addColorStop(1, 'rgba(58,58,58,0)');   /* 二轮：打蜡亮斑收敛 */ rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.lineWidth = 1.2; rg.strokeStyle = 'rgba(150,150,150,.7)';
  for (const [x0, y0, x1, y1, cx, cy] of scr) { rg.beginPath(); rg.moveTo(x0, y0); rg.quadraticCurveTo(cx, cy, x1, y1); rg.stroke(); }
  // 二轮：大片污渍 / 鞋印 / 逐块内阴影 / 磨损走道（私有 r2；粗糙度同步：脏处更糙、走道磨亮）
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    g.strokeStyle = 'rgba(18,22,18,.28)'; g.lineWidth = 2; g.strokeRect(x * t + 2, y * t + 2, t - 4, t - 4);
    g.strokeStyle = 'rgba(225,232,218,.13)'; g.beginPath(); g.moveTo(x * t + 3, y * t + t - 3); g.lineTo(x * t + 3, y * t + 3); g.lineTo(x * t + t - 3, y * t + 3); g.stroke();
    if (r2() < 0.22) { g.fillStyle = `rgba(30,34,26,${0.14 + r2() * 0.16})`; g.fillRect(x * t + 3, y * t + 3, t - 6, t - 6); }   // 整块发暗的旧砖
  }
  for (let i = 0; i < 26; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 95, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(34,36,28,${0.13 + r2() * 0.15})`); gr.addColorStop(1, 'rgba(34,36,28,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
    const gr2 = rg.createRadialGradient(x, y, 0, x, y, r); gr2.addColorStop(0, 'rgba(190,190,190,.4)'); gr2.addColorStop(1, 'rgba(190,190,190,0)'); rg.fillStyle = gr2; rg.fillRect(0, 0, S, S); }
  for (let i = 0; i < 34; i++) {   // 鞋印：一前一后成对，鞋底椭圆 + 鞋跟
    const x = r2() * S, y = r2() * S, a = r2() * TAU;
    for (const s of [0, 1]) { g.save(); g.translate(x + Math.cos(a) * s * 26, y + Math.sin(a) * s * 26); g.rotate(a + (s ? 0.12 : -0.12));
      g.fillStyle = `rgba(16,18,14,${0.20 + r2() * 0.18})`; g.beginPath(); g.ellipse(0, 0, 13, 5, 0, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(-15, 0, 4.5, 4, 0, 0, TAU); g.fill(); g.restore(); }
  }
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 18 + r2() * 60; g.strokeStyle = r2() < 0.5 ? `rgba(14,16,12,${0.18 + r2() * 0.2})` : `rgba(215,222,208,${0.10 + r2() * 0.12})`; g.lineWidth = 1.4 + r2() * 2.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L / 2, y + Math.sin(a) * L / 2 + (r2() - 0.5) * 22, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  return { map: tex(c), roughnessMap: tex(rc, [1, 1], false) };
}
export function floorTextures(lab = false) {
  if (lab) return labFloorTextures();   // 序章试验室专用版本（其他关卡沿用旧图，不受影响）
  const S = 512, c = canvas(S), g = c.getContext('2d'), rc = canvas(S), rg = rc.getContext('2d');
  const n = 8, t = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (x + y) % 2 === 0;
    const v = a ? [170, 178, 163] : [158, 168, 155];                  // 两色差别收小，别像棋盘
    const j = (rnd() - 0.5) * 10;
    g.fillStyle = `rgb(${v[0] + j},${v[1] + j},${v[2] + j})`; g.fillRect(x * t, y * t, t, t);
    // 油毡里的碎花纹
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${a ? '120,125,110' : '205,210,195'},${0.22 * rnd()})`; g.fillRect(x * t + rnd() * t, y * t + rnd() * t, 2 + rnd() * 6, 1 + rnd() * 2); }
  }
  g.strokeStyle = 'rgba(60,64,55,.55)'; g.lineWidth = 1.5;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.stroke(); g.beginPath(); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
  // 擦痕
  g.strokeStyle = 'rgba(40,40,35,.18)'; g.lineWidth = 2;
  for (let i = 0; i < 30; i++) { const x = rnd() * S, y = rnd() * S, a = rnd() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }
  // 细划痕（亮 / 暗）+ 鞋跟黑印 + 走道磨亮的区域；划痕同时写进粗糙度
  const r2 = lrng(2903), scr = [];
  for (let i = 0; i < 160; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 46, bend = (r2() - 0.5) * 10; scr.push([x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, x + Math.cos(a) * L / 2 - Math.sin(a) * bend, y + Math.sin(a) * L / 2 + Math.cos(a) * bend, r2() < 0.55]); }
  for (const [x0, y0, x1, y1, cx, cy, light] of scr) { g.strokeStyle = light ? 'rgba(235,240,228,.13)' : 'rgba(35,38,30,.16)'; g.lineWidth = light ? 0.9 : 1.1; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 28; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 3 + r2() * 9; g.strokeStyle = `rgba(12,12,10,${0.15 + r2() * 0.25})`; g.lineWidth = 1.5 + r2() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  for (let i = 0; i < 10; i++) { const x = r2() * S, y = r2() * S, r = 40 + r2() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(196,200,186,.10)'); gr.addColorStop(1, 'rgba(196,200,186,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  grime(g, S, S, 0.12);
  // 粗糙度：蜡面整体光亮，接缝和脏处更糙
  rg.fillStyle = '#383838'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 20; i++) { const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 90; const gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(150,150,150,.6)'); gr.addColorStop(1, 'rgba(150,150,150,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.strokeStyle = '#a0a0a0'; rg.lineWidth = 3;
  for (let i = 0; i <= n; i++) { rg.beginPath(); rg.moveTo(i * t, 0); rg.lineTo(i * t, S); rg.stroke(); rg.beginPath(); rg.moveTo(0, i * t); rg.lineTo(S, i * t); rg.stroke(); }
  // 新打蜡的亮斑（更光滑 → 灯盘倒影更清楚），划痕处发乌
  for (let i = 0; i < 14; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 80, gr = rg.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,20,20,.55)'); gr.addColorStop(1, 'rgba(20,20,20,0)'); rg.fillStyle = gr; rg.fillRect(0, 0, S, S); }
  rg.lineWidth = 1.2; rg.strokeStyle = 'rgba(150,150,150,.7)';
  for (const [x0, y0, x1, y1, cx, cy] of scr) { rg.beginPath(); rg.moveTo(x0, y0); rg.quadraticCurveTo(cx, cy, x1, y1); rg.stroke(); }
  return { map: tex(c), roughnessMap: tex(rc, [1, 1], false) };
}
// 桌面富美家：米白底上极细的亚麻纹 + 浅灰碎点，边缘发暗、手肘常放的地方磨得发亮，几个杯底水印圈和铅笔印
//   （以前和椅子共用一张外壳磨损图，灯下是一整块亮白）。自己的随机数，不动模块 rnd
function formicaTexture() {
  const S = 512, c = canvas(S), g = c.getContext('2d'), r2 = lrng(9157);
  g.fillStyle = '#d9d2bd';   /* 二轮：台面压暗一档，不再是整块亮白 */ g.fillRect(0, 0, S, S);   // r3：斑点 / 云斑 / 暗角大幅收敛 → 干净米白台面 + 细纹（r2 太脏像石材）
  for (let y = 0; y < S; y += 2) { g.fillStyle = `rgba(120,112,95,${0.018 + r2() * 0.015})`; g.fillRect(0, y, S, 1); }   // r2：亚麻纹加深（远看 mip 后也留得下一点）
  for (let x = 0; x < S; x += 3) { g.fillStyle = `rgba(120,112,95,${0.012 + r2() * 0.012})`; g.fillRect(x, 0, 1, S); }
  for (let i = 0; i < 1400; i++) { const l = r2() < 0.35; g.fillStyle = l ? 'rgba(255,255,250,.10)' : `rgba(95,92,82,${0.03 + r2() * 0.04})`; g.fillRect(r2() * S, r2() * S, 1 + r2() * 0.8, 1 + r2() * 0.8); }
  for (let i = 0; i < 24; i++) { const x = r2() * S, y = r2() * S, r = 20 + r2() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r), dk = r2() < 0.6; gr.addColorStop(0, dk ? `rgba(110,100,80,${0.012 + r2() * 0.012})` : 'rgba(255,252,242,.025)'); gr.addColorStop(1, 'rgba(110,100,80,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }   // 低频云斑：中距离也看得出是塑料贴面不是白板
  { const gr = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.72); gr.addColorStop(0, 'rgba(90,80,60,0)'); gr.addColorStop(1, 'rgba(90,80,60,.06)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  for (let i = 0; i < 7; i++) { const x = S * (0.12 + r2() * 0.76), y = S * (0.15 + r2() * 0.7), r = 13 + r2() * 7; g.strokeStyle = `rgba(96,80,54,${0.13 + r2() * 0.12})`; g.lineWidth = 2.2;   /* 二轮：杯底水印圈看得见 */ g.beginPath(); g.arc(x, y, r, r2() * TAU, r2() * TAU + TAU * 0.8); g.stroke(); }
  g.lineCap = 'round';
  for (let i = 0; i < 40; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 6 + r2() * 30; g.strokeStyle = r2() < 0.5 ? 'rgba(70,70,75,.05)' : 'rgba(255,255,250,.10)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
  for (let i = 0; i < 22; i++) { const x = r2() * S, y = r2() * S, r = 16 + r2() * 46, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(92,82,60,${0.05 + r2() * 0.07})`); gr.addColorStop(1, 'rgba(92,82,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  g.strokeStyle = 'rgba(70,64,50,.30)'; g.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) { const x = r2() * S, y = r2() * S, a = r2() * TAU, L = 14 + r2() * 55; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }   // 刀痕/划痕
  return tex(c);
}
export function ceilingTexture() {
  // 一张图 = 4×4 块 60 cm 吸音板（2.4 m）：每块色调略有差别，T 型龙骨两侧有压出来的细影，
  //   其中两块有黄褐色的水渍圈、一块整体发黄（旧板），不再每 60 cm 重复一模一样的图案
  const N = 4, T = 256, S = N * T, c = canvas(S), g = c.getContext('2d'), r2 = lrng(6619);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const v = 198 + (r2() - 0.5) * 26, yel = (i === 2 && j === 1) ? 26 : (i === 0 && j === 3) ? 14 : 0;   // 二轮：逐板色差拉开、两块发黄旧板
    g.fillStyle = `rgb(${v | 0},${(v - 3 - yel * 0.3) | 0},${(v - 10 - yel) | 0})`; g.fillRect(i * T, j * T, T, T);
  }
  for (let k = 0; k < 30000; k++) { g.fillStyle = `rgba(84,80,70,${0.55 * r2()})`; g.fillRect(r2() * S, r2() * S, 1.4 + r2() * 1.8, 1.4 + r2() * 1.8); }   // 二轮：吸音孔加深加大
  for (const [i, j, rr] of [[1, 2, 88], [3, 0, 62], [0, 1, 52]]) {   // 二轮：水渍圈加大、加第三处          // 水渍圈：深色外沿 + 浅褐内部
    const x = i * T + T * (0.35 + r2() * 0.3), y = j * T + T * (0.35 + r2() * 0.3), gr = g.createRadialGradient(x, y, rr * 0.2, x, y, rr);
    gr.addColorStop(0, 'rgba(150,120,70,.10)'); gr.addColorStop(0.82, 'rgba(150,120,70,.16)'); gr.addColorStop(0.92, 'rgba(110,80,40,.28)'); gr.addColorStop(1, 'rgba(110,80,40,0)');
    g.fillStyle = gr; g.fillRect(i * T, j * T, T, T);
  }
  for (let i = 0; i <= N; i++) {                                // T 型龙骨（两侧各 2.5 px，接缝跨图连续）+ 板边细影
    g.fillStyle = '#5f5c54'; g.fillRect(i * T - 4, 0, 8, S); g.fillRect(0, i * T - 4, S, 8);   // 二轮：T 型龙骨压黑加宽，格子读得出来
    g.fillStyle = 'rgba(30,28,22,.30)'; g.fillRect(i * T + 4, 0, 6, S); g.fillRect(0, i * T + 4, S, 6); g.fillStyle = 'rgba(255,255,248,.14)'; g.fillRect(i * T - 6, 0, 2, S); g.fillRect(0, i * T - 6, S, 2);
  }
  grime(g, S, S, 0.06);
  rndBurn(10104 - 104);                                       // 旧版 ceilingTexture 用掉 10104 次 rnd，新版 104 次
  return tex(c);
}
export function concreteTextures(base = [94, 97, 95]) {   // 二轮：冷灰基底；三轮 1024
  const S = 1024, c = canvas(S), g = c.getContext('2d'), hc = canvas(S), hg = hc.getContext('2d');
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, S, S); hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { const v = (rnd() - 0.5) * 50; g.fillStyle = `rgba(${base[0] + v},${base[1] + v},${base[2] + v},.35)`; g.fillRect(rnd() * S, rnd() * S, 2, 2); hg.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},.12)`; hg.fillRect(rnd() * S, rnd() * S, 3, 3); }
  // 雨水冲刷的竖向水渍
  for (let i = 0; i < 40; i++) { const x = rnd() * S, gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, 'rgba(40,45,35,0)'); gr.addColorStop(0.4 + rnd() * 0.4, 'rgba(40,45,35,.25)'); gr.addColorStop(1, 'rgba(40,45,35,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + rnd() * 10, S); }
  grime(g, S, S, 0.18);
  { const r2 = lrng(base[0] * 31 + base[1] * 7 + 5);   // 二轮：裂纹/骨料石子/湿斑/模板接缝（私有随机）
    g.lineCap = 'round';
    for (let i = 0; i < 16; i++) { let x = r2() * S, y = r2() * S; g.strokeStyle = `rgba(28,30,28,${0.4 + r2() * 0.35})`; g.lineWidth = 1 + r2() * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r2() - 0.5) * 70; y += (r2() - 0.5) * 70; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 700; i++) { const v = 60 + r2() * 110; g.fillStyle = `rgba(${v | 0},${v | 0},${v * 0.96 | 0},${0.35 + r2() * 0.4})`; g.beginPath(); g.arc(r2() * S, r2() * S, 1 + r2() * 3.2, 0, TAU); g.fill(); }
    for (let i = 0; i < 22; i++) { const x = r2() * S, y = r2() * S, r = 30 + r2() * 110, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(24,28,26,${0.16 + r2() * 0.2})`); gr.addColorStop(1, 'rgba(24,28,26,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
    g.fillStyle = 'rgba(30,32,30,.35)'; g.fillRect(0, S / 2 - 1.5, S, 3); g.fillRect(S / 2 - 1.5, 0, 3, S);
    g.fillStyle = 'rgba(220,222,214,.10)'; g.fillRect(0, S / 2 + 1.5, S, 1.5); g.fillRect(S / 2 + 1.5, 0, 1.5, S);
  }
  return { map: tex(c), normalMap: tex(normalFrom(hc, 2.5), [1, 1], false) };
}
export function groundTexture() {
  const S = 1024, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#4e4c42';   /* 二轮：湿泥底色压深，细节靠对比读出来 */ g.fillRect(0, 0, S, S);
  for (let i = 0; i < 42000; i++) { const k = rnd(); g.fillStyle = k < 0.5 ? `rgba(34,30,20,${0.65 * rnd()})` : k < 0.8 ? `rgba(24,38,22,${0.6 * rnd()})` : `rgba(92,88,74,${0.4 * rnd()})`;   /* 修丑轮：草/碎石笔触降饱和压暗 */   /* 二轮：泥/草/碎石三色对比拉开（rnd 次数不变） */ g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 5); }
  for (let i = 0; i < 60; i++) { const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 50, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(25,25,18,.35)'); gr.addColorStop(1, 'rgba(15,15,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  { const r2 = lrng(4711);   // 二轮：草叶笔触 / 石子 / 落叶 / 泥洼（私有随机）
    g.lineCap = 'round';
    for (let i = 0; i < 1100; i++) { const x = r2() * S, y = r2() * S, a = -Math.PI / 2 + (r2() - 0.5) * 1.1, L = 5 + r2() * 13; g.strokeStyle = `rgba(${28 + r2() * 24 | 0},${44 + r2() * 28 | 0},${26 + r2() * 18 | 0},${0.3 + r2() * 0.35})`;   /* 修丑轮：深墨绿草叶 */ g.lineWidth = 1 + r2() * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
    for (let i = 0; i < 650; i++) { const v = 48 + r2() * 58;   /* 修丑轮：石子灰 */ g.fillStyle = `rgba(${v | 0},${v * 0.97 | 0},${v * 0.9 | 0},${0.4 + r2() * 0.5})`; g.beginPath(); g.ellipse(r2() * S, r2() * S, 1 + r2() * 3.4, 0.8 + r2() * 2.2, r2() * TAU, 0, TAU); g.fill(); }
    for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(${58 + r2() * 38 | 0},${40 + r2() * 24 | 0},${24 + r2() * 16 | 0},${0.28 + r2() * 0.3})`; g.save(); g.translate(r2() * S, r2() * S); g.rotate(r2() * TAU); g.beginPath(); g.ellipse(0, 0, 2.2 + r2() * 4, 1.2 + r2() * 2.2, 0, 0, TAU);   /* 修丑轮：暗褐落叶小片 */ g.fill(); g.restore(); }
    for (let i = 0; i < 26; i++) { const x = r2() * S, y = r2() * S, r = 22 + r2() * 80, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(16,18,14,${0.22 + r2() * 0.24})`); gr.addColorStop(1, 'rgba(16,18,14,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
  }
  return tex(c);
}
export function asphaltTexture() {
  const S = 1024, c = canvas(S), g = c.getContext('2d');
  g.fillStyle = '#1d1e1f'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, 9000, 0.5, '70,70,70', 1.3);
  g.fillStyle = 'rgba(205,182,84,.55)'; for (let y = 0; y < S; y += 128) g.fillRect(S / 2 - 3.5, y, 7, 70);   // 中线（磨损发淡）
  { const r2 = lrng(8841);   // 二轮：裂缝/补丁/油渍/焦油缝/骨料（私有随机）
    g.lineCap = 'round';
    for (let i = 0; i < 20; i++) { let x = r2() * S, y = r2() * S; g.strokeStyle = `rgba(6,6,7,${0.55 + r2() * 0.4})`; g.lineWidth = 1.6 + r2() * 2.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r2() - 0.5) * 90; y += (r2() - 0.5) * 90; g.lineTo(x, y); } g.stroke();
      g.strokeStyle = 'rgba(150,150,144,.16)'; g.lineWidth = 1; g.stroke(); }
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(${26 + r2() * 16 | 0},${27 + r2() * 14 | 0},${28 + r2() * 12 | 0},.85)`; const x = r2() * S * 0.8, y = r2() * S * 0.8, w = 50 + r2() * 130, h = 40 + r2() * 100; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(8,8,9,.8)'; g.lineWidth = 3; g.strokeRect(x, y, w, h); }
    for (let i = 0; i < 16; i++) { const x = r2() * S, y = r2() * S, r = 18 + r2() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(4,5,7,${0.35 + r2() * 0.35})`); gr.addColorStop(1, 'rgba(4,5,7,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); }
    for (let i = 0; i < 900; i++) { const v = 70 + r2() * 110; g.fillStyle = `rgba(${v | 0},${v | 0},${v * 0.95 | 0},${0.3 + r2() * 0.45})`; g.fillRect(r2() * S, r2() * S, 1 + r2() * 2.4, 1 + r2() * 2.4); }
  }
  return tex(c);
}
// 菱形网格铁丝网（alpha）
export function fenceTexture() {
  const S = 128, c = canvas(S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  const wires = [[0, 0, S, S], [S, 0, 0, S], [-S / 2, 0, S / 2, S], [S / 2, 0, S * 1.5, S], [S / 2, 0, -S / 2, S], [S * 1.5, 0, S / 2, S]];
  g.strokeStyle = 'rgba(52,58,54,1)'; g.lineWidth = 5.0;   // 二轮：深色底线 + 亮芯，铁丝有体积、不发金（总宽仍小于一轮的 6px）
  for (const [a, b, d, e] of wires) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  g.strokeStyle = 'rgba(196,204,198,1)'; g.lineWidth = 2.6;
  for (const [a, b, d, e] of wires) { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }
  g.fillStyle = 'rgba(120,96,64,.85)';   // 交叉结上的锈点
  for (const [x, y] of [[0, 0], [S / 2, S / 2], [S, 0], [0, S], [S, S], [S / 2, -S / 2], [-S / 2, S / 2], [S * 1.5, S / 2], [S / 2, S * 1.5]]) { g.beginPath(); g.arc(x, y, 3.4, 0, TAU); g.fill(); }
  const t = tex(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function signTexture(lines, { w = 512, h = 128, bg = '#f1efe6', fg = '#1e2a3a', border = '#1e2a3a', font = 'bold 54px "Arial Narrow", Arial, sans-serif', glow = false } = {}) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (glow) { g.shadowColor = fg; g.shadowBlur = 18; }
  lines.forEach((ln, i) => { g.font = ln.font || font; g.fillText(ln.text, w / 2, h * (i + 0.5) / lines.length + (ln.dy || 0)); });
  grime(g, w, h, 0.08);
  return tex(c);
}
export function clockTexture(hh, mm) {
  const S = 256, c = canvas(S), g = c.getContext('2d'), r = S / 2;
  g.fillStyle = '#f4f1e6'; g.beginPath(); g.arc(r, r, r - 4, 0, TAU); g.fill();
  g.lineWidth = 10; g.strokeStyle = '#222'; g.stroke();
  for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, L = i % 5 ? 8 : 20; g.lineWidth = i % 5 ? 2 : 5; g.beginPath(); g.moveTo(r + Math.sin(a) * (r - 14), r - Math.cos(a) * (r - 14)); g.lineTo(r + Math.sin(a) * (r - 14 - L), r - Math.cos(a) * (r - 14 - L)); g.stroke(); }
  g.fillStyle = '#222'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('U.S. GOVERNMENT', r, r + 52);
  const hand = (a, L, wd, col) => { g.strokeStyle = col; g.lineWidth = wd; g.lineCap = 'round'; g.beginPath(); g.moveTo(r, r); g.lineTo(r + Math.sin(a) * L, r - Math.cos(a) * L); g.stroke(); };
  hand((hh % 12 + mm / 60) / 12 * TAU, r * 0.5, 9, '#1a1a1a');
  hand(mm / 60 * TAU, r * 0.75, 6, '#1a1a1a');
  hand(0.3 * TAU, r * 0.8, 2, '#b02020');
  return tex(c);
}
// ---- 序章专用的高清挂钟 / 标牌（其他关卡仍用上面的 clockTexture / signTexture）
export function clockTextureHD(hh, mm, ss = 12) {
  const S = 512, c = canvas(S), g = c.getContext('2d'), r = S / 2;
  { const gr = g.createRadialGradient(r, r * 0.9, r * 0.1, r, r, r); gr.addColorStop(0, '#f6f3e9'); gr.addColorStop(1, '#e3dfd2'); g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 2, 0, TAU); g.fill(); }
  g.strokeStyle = '#1b1b1b'; g.lineCap = 'butt';
  for (let i = 0; i < 60; i++) { const a = i / 60 * TAU, big = !(i % 5), L = big ? 30 : 12; g.lineWidth = big ? 9 : 3;
    g.beginPath(); g.moveTo(r + Math.sin(a) * (r - 18), r - Math.cos(a) * (r - 18)); g.lineTo(r + Math.sin(a) * (r - 18 - L), r - Math.cos(a) * (r - 18 - L)); g.stroke(); }
  g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 50px "Helvetica Neue", Helvetica, Arial, sans-serif';
  for (let i = 1; i <= 12; i++) { const a = i / 12 * TAU; g.fillText(String(i), r + Math.sin(a) * (r - 88), r - Math.cos(a) * (r - 88) + 2); }
  g.font = '600 15px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('STANDARD ELECTRIC TIME', r, r - 82);
  g.font = '500 13px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.fillText('U.S. GOVERNMENT', r, r + 96);
  // 指针：锥形（不是一根粗线），先画一层软投影，指针像浮在表盘上
  const hand = (a, L, w0, w1, tail, col, sh) => { g.save(); g.translate(r + (sh ? 4 : 0), r + (sh ? 6 : 0)); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(-w0, tail); g.lineTo(-w1, -L); g.lineTo(0, -L - w1 * 2); g.lineTo(w1, -L); g.lineTo(w0, tail); g.closePath(); g.fill(); g.restore(); };
  const ah = (hh % 12 + mm / 60) / 12 * TAU, am = (mm + ss / 60) / 60 * TAU, as = ss / 60 * TAU;
  g.filter = 'blur(3px)'; hand(ah, r * 0.5, 9, 6, 28, 'rgba(0,0,0,.28)', 1); hand(am, r * 0.74, 7, 4, 30, 'rgba(0,0,0,.28)', 1); g.filter = 'none';
  hand(ah, r * 0.5, 9, 6, 28, '#151515'); hand(am, r * 0.74, 7, 4, 30, '#151515');
  g.save(); g.translate(r, r); g.rotate(as); g.fillStyle = '#b3201b'; g.fillRect(-1.6, -r * 0.8, 3.2, r * 0.8 + 50); g.beginPath(); g.arc(0, 38, 9, 0, TAU); g.fill(); g.restore();
  g.fillStyle = '#222'; g.beginPath(); g.arc(r, r, 11, 0, TAU); g.fill(); g.fillStyle = '#b3201b'; g.beginPath(); g.arc(r, r, 5, 0, TAU); g.fill();
  // 表框压在表盘外沿的一圈内阴影（顶上重）
  { const gr = g.createRadialGradient(r, r + 14, r * 0.82, r, r, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.30)'); g.fillStyle = gr; g.beginPath(); g.arc(r, r, r - 2, 0, TAU); g.fill(); }
  grime(g, S, S, 0.05, lrng(8822));
  return tex(c);
}
// 刻字塑料铭牌：上亮下暗的微渐变、内沿一圈细线、字是压进去的（下沿一像素亮边）、四角螺丝、边缘磨损
export function plaqueTexture(lines, { w = 512, h = 128, bg = '#ebe7da', fg = '#1e2a3a', border = '#1e2a3a', font = 'bold 54px Arial', glow = false, bw = 0.025, ba = 0.85, frame = 0 } = {}) {
  const c = canvas(w, h), g = c.getContext('2d'), R = lrng(w * 7 + h * 13 + lines.length);
  const fam = f => f.replace(/"?Arial Narrow"?,\s*/, '').replace(/Arial(, sans-serif)?/, '"DIN Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.10)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  if (frame) { const f = h * frame;   // r3：完整金属牌框（连续实线；原内缩深色细框 + 边缘污点远看断成虚线）
    g.lineWidth = f; g.strokeStyle = '#8e908b'; g.strokeRect(f / 2, f / 2, w - f, h - f);
    g.lineWidth = Math.max(2, h * 0.012); g.strokeStyle = 'rgba(255,255,255,.45)'; g.strokeRect(1.5, 1.5, w - 3, h - 3);
    g.strokeStyle = 'rgba(25,25,22,.55)'; g.strokeRect(f, f, w - 2 * f, h - 2 * f); }
  if (border && !frame) { g.strokeStyle = border; g.globalAlpha = ba; g.lineWidth = Math.max(2, h * bw); const k = h * 0.09; g.strokeRect(k, k, w - 2 * k, h - 2 * k); g.globalAlpha = 1; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = Math.round(h * 0.03) + 'px';
  lines.forEach((ln, i) => { const y = h * (i + 0.5) / lines.length + (ln.dy || 0); g.font = fam(ln.font || font);
    const k = Math.min(1, w * 0.86 / Math.max(1, g.measureText(ln.text).width));   // 太长就横向压窄（不溢出铭牌）
    g.save(); g.translate(w / 2, y); g.scale(k, 1);
    if (glow) { g.shadowColor = fg; g.shadowBlur = 14; g.fillStyle = fg; g.fillText(ln.text, 0, 0); }
    else { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(ln.text, 0, 1.5); g.fillStyle = fg; g.fillText(ln.text, 0, 0); }
    g.restore(); });
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  for (const [x, y] of [[h * 0.2, h * 0.2], [w - h * 0.2, h * 0.2], [h * 0.2, h * 0.8], [w - h * 0.2, h * 0.8]]) { if (border === null) break; const rr = h * 0.045; g.fillStyle = '#8d8f8c'; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill(); g.strokeStyle = '#3a3b3a'; g.lineWidth = Math.max(1, rr * 0.3); g.beginPath(); g.moveTo(x - rr, y); g.lineTo(x + rr, y); g.stroke(); }
  if (!frame) for (let i = 0; i < 60; i++) { const e = R() * 4 | 0, u = R(), v = R() * 4; const [x, y] = e === 0 ? [u * w, v] : e === 1 ? [u * w, h - v] : e === 2 ? [v, u * h] : [w - v, u * h]; g.fillStyle = `rgba(70,62,48,${0.15 + R() * 0.25})`; g.fillRect(x, y, 1 + R() * 3, 1 + R() * 2); }
  grime(g, w, h, 0.06, R);
  rndBurn(104);                                               // 旧版 signTexture 里 grime 用掉 26×4 次模块 rnd；铭牌改用私有 R 后要补上，否则后面布草堆尺寸漂移 → 光照贴图哈希变
  return tex(c);
}
// CRT 屏幕：绿色荧光、扫描线；内容每帧重画（脑电波形 / 读数）
export function makeCRT(kind) {
  const c = canvas(256, 192), g = c.getContext('2d'), t = tex(c);
  let ph = rnd() * 10;
  const draw = (dt, level) => {
    ph += dt;
    g.fillStyle = 'rgba(2,10,4,0.55)'; g.fillRect(0, 0, 256, 192);
    g.strokeStyle = 'rgba(80,255,140,.9)'; g.lineWidth = 2; g.shadowColor = '#4f8'; g.shadowBlur = 6;
    if (kind === 'eeg') {
      for (let ch = 0; ch < 6; ch++) {
        g.beginPath();
        for (let x = 0; x < 256; x += 2) {
          const k = ph * 3 + x * 0.05;
          const amp = 6 + level * 18 * (ch === 2 ? 1.6 : 1);
          const y = 18 + ch * 30 + Math.sin(k * (1 + ch * 0.3)) * amp * 0.5 + Math.sin(k * 3.7 + ch) * amp * 0.3 + (rnd() - 0.5) * amp * 0.4 * (0.4 + level);
          x ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
      }
    } else {
      g.font = '16px monospace'; g.fillStyle = 'rgba(90,255,150,.95)';
      g.fillText('SUBJECT 011   SESSION 46', 10, 24);
      g.fillText(`PSI LOAD   ${(level * 100).toFixed(1).padStart(5, ' ')}`, 10, 54);
      g.fillText(`OBJ DISP   ${(level * 0.61).toFixed(3)} M`, 10, 80);
      g.fillText(`TIME 20:${String(22 + Math.floor(ph / 60)).padStart(2, '0')}:${String(Math.floor(ph % 60)).padStart(2, '0')}`, 10, 106);
      g.fillRect(10, 130, 236 * Math.min(1, level), 14);
      g.strokeRect(10, 130, 236, 14);
      if (Math.floor(ph * 2) % 2) g.fillText('> RECORDING _', 10, 172);
    }
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 192; y += 3) g.fillRect(0, y, 256, 1);
    t.needsUpdate = true;
  };
  draw(0, 0.2);
  return { tex: t, draw };
}

// ---------------------------------------------------------------- helpers
// 圆角盒子（倒角能接住高光，是“不像方块”的关键）：BoxGeometry 细分后把顶点推到圆角面上
const _rbCache = new Map();
export function roundedBox(w, h, d, r, seg = 2) {
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const key = [w, h, d, r, seg].map(v => v.toFixed(4)).join(',');
  if (_rbCache.has(key)) return _rbCache.get(key);
  const n = seg * 2 + 1;
  const g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array;
  const box = new THREE.Vector3(w, h, d).divideScalar(2).subScalar(r);
  const half = 0.5 / n, p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0, j = 0; i < P.length; i += 3, j += 2) {
    p.fromArray(P, i); nn.copy(p);
    nn.x -= Math.sign(nn.x) * half; nn.y -= Math.sign(nn.y) * half; nn.z -= Math.sign(nn.z) * half;
    nn.normalize();
    P[i] = box.x * Math.sign(p.x) + nn.x * r; P[i + 1] = box.y * Math.sign(p.y) + nn.y * r; P[i + 2] = box.z * Math.sign(p.z) + nn.z * r;
    N[i] = nn.x; N[i + 1] = nn.y; N[i + 2] = nn.z;
  }
  // 贴图坐标：按世界尺寸铺（和普通盒子一样 0..1 / 面）
  g.attributes.position.needsUpdate = true;
  _rbCache.set(key, g);
  return g;
}
// 接触阴影：贴地（或贴桌面）的一片软黑斑，补阴影贴图分辨率不够、桌椅柜子像飘着的问题
let _blobTex = null;
const _blobMats = new Map();
function blobTexture() {
  if (_blobTex) return _blobTex;
  const N = 128, c = canvas(N), g = c.getContext('2d'), img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, d = Math.pow(u ** 4 + v ** 4, 0.25);
    const a = 1 - Math.min(1, Math.max(0, (d - 0.12) / 0.88)), i = (y * N + x) * 4;   // 二轮：接触阴影核心压实
    img.data[i + 3] = 255 * a * a * (3 - 2 * a);
  }
  g.putImageData(img, 0, 0);
  return (_blobTex = new THREE.CanvasTexture(c));
}
export function blobMaterial(opacity = 0.5) {
  const key = opacity.toFixed(2);
  if (!_blobMats.has(key)) _blobMats.set(key, new THREE.MeshBasicMaterial({ color: 0x000000, map: blobTexture(), transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  return _blobMats.get(key);
}
export function contactBlob(parent, w, d, x = 0, y = 0.003, z = 0, opacity = 0.5) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), blobMaterial(opacity));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1;
  m.castShadow = false; m.receiveShadow = false; m.userData.dyn = true; m.userData.blob = true;
  parent.add(m); return m;
}
// 墙面环境光遮蔽：贴地 / 贴天花 / 阴角变暗（阴角坐标在 buildPrologueSet 末尾从墙段算出来）
const AO_N = 40;
export function roomAO(mat, stage, H = 3) {
  if (!stage.aoC) stage.aoC = { value: Array.from({ length: AO_N }, () => new THREE.Vector2(1e4, 1e4)) };
  const uC = stage.aoC, uH = { value: H };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uAOC = uC; sh.uniforms.uAOH = uH;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAOP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAOP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAOP; uniform vec2 uAOC[${AO_N}]; uniform float uAOH;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float dC = 1e4; for (int i = 0; i < ${AO_N}; i++) dC = min(dC, distance(vAOP.xz, uAOC[i]));
          float ao = mix(0.30, 1., smoothstep(0.0, 0.85, vAOP.y)) * mix(0.45, 1., smoothstep(0.0, 0.6, uAOH - vAOP.y)) * mix(0.28, 1., smoothstep(0.05, 1.25, dC));   // 二轮：墙角/贴地 AO 大幅加重
          reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao; reflectedLight.directDiffuse *= mix(1., ao, 0.55); }`);
  };
  mat.customProgramCacheKey = () => 'roomAO3';
  return mat;
}
// 灯盘的抛物面格栅：4×8 小格，合成一个几何体（每个灯盘只多一个 mesh）
let _louvG = null;
function louverGeometry() {
  if (_louvG) return _louvG;
  const parts = [];
  for (const x of [-0.14, 0, 0.14]) parts.push(new THREE.BoxGeometry(0.013, 0.058, 1.16).translate(x, 0, 0));   // 二轮：格栅叶片加厚加深，斜看有实在的格子
  for (let i = 1; i < 8; i++) parts.push(new THREE.BoxGeometry(0.56, 0.058, 0.013).translate(0, 0, -0.58 + i * 0.145));
  const P = [], Nn = [], U = [];
  for (const p of parts) { const q = p.toNonIndexed(); P.push(...q.attributes.position.array); Nn.push(...q.attributes.normal.array); U.push(...q.attributes.uv.array); }
  _louvG = new THREE.BufferGeometry();
  _louvG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  _louvG.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  _louvG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return _louvG;
}
// 灯盘发光面：每一格中间亮、往格栅边上衰减，灯管两头稍暗（不再是一整块过曝的白）
function trofferLensTexture() {
  const W = 64, Hh = 128, c = canvas(W, Hh), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
  const cw = W / 4, ch = Hh / 8;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const cx = (i + 0.5) * cw, cy = (j + 0.5) * ch, gr = g.createRadialGradient(cx, cy, 0, cx, cy, ch * 0.62);
    const e = 0.56 + 0.14 * Math.sin((j + 0.5) / 8 * Math.PI);          // r3：峰值 0.84→0.70（线性 0.674→0.448；运行时 emissive≈3.23 → 灯心约 2.18→1.45），prologue.js 每帧覆盖 emissiveIntensity，只能在贴图压          // 峰值 1.0→0.84，格子边缘 0.45→0.28：不再一整块过曝
    gr.addColorStop(0, `rgba(255,255,255,${e})`); gr.addColorStop(0.45, `rgba(195,195,195,${e * 0.34})`); gr.addColorStop(1, `rgba(70,70,70,${e * 0.08})`);   // 二轮：格心到格边衰减拉大
    g.fillStyle = gr; g.fillRect(i * cw + 3, j * ch + 3, cw - 6, ch - 6);   // 二轮：格缝再宽一档
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 观察玻璃（单向镜那种）：平面反射渲染到 1/3 分辨率的贴图，按菲涅尔和玻璃后面的暗度混合
export function makeReflectiveGlass(renderer, w, h) {
  const size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  const rt = new THREE.WebGLRenderTarget(Math.max(256, (size.x / 3) | 0), Math.max(144, (size.y / 3) | 0), { type: THREE.HalfFloatType });
  const textureMatrix = new THREE.Matrix4();
  const mat = new THREE.ShaderMaterial({
    uniforms: { tRefl: { value: rt.texture }, textureMatrix: { value: textureMatrix }, uK: { value: 0.30 } },   // 0.46→0.30：倒影淡一点，后面控制室看得清
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = textureMatrix * vec4(position,1.); vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform sampler2D tRefl; uniform float uK; varying vec4 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vec3 v = normalize(cameraPosition - vW); float f = 0.06 + 0.94 * pow(1. - abs(dot(v, vN)), 5.);
        vec3 r = texture2D(tRefl, vUv.xy / vUv.w).rgb;
        // 擦干净的玻璃：去掉以前的污痕调制（smudge）和整片灰雾
        float lum = dot(r, vec3(0.299, 0.587, 0.114));
        // 倒影里的亮处（灯盘、红光、白大褂）再抬一档 = 玻璃上看得见的高光
        vec3 hi = r * smoothstep(0.22, 0.9, lum) * 0.6;
        // 斜射高光带：一宽一窄两道干净的亮带（窄、边缘利落，不是雾状拖痕），倒影再暗也认得出这是玻璃
        float s = vW.x * 0.85 + vW.y * 1.35;
        float streak = 0.32 * pow(max(0., sin(s * 1.3 + 0.6)), 60.) + 0.16 * pow(max(0., sin(s * 1.3 + 0.95)), 220.);
        float k = uK + f * 0.7;
        vec3 col = r * k * (1. + streak * 1.2) + hi + vec3(0.05, 0.055, 0.058) * streak;
        // 预乘输出：倒影直接叠加；a 只决定后面控制室被压暗多少（0.06 起：正看几乎透明）
        float a = clamp(0.06 + f * 0.45 + uK * 0.12 + streak * 0.05, 0., 0.75);
        gl_FragColor = vec4(col, a); }`,
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  const plane = new THREE.Plane(), normal = new THREE.Vector3(), wpos = new THREE.Vector3(), cpos = new THREE.Vector3();
  const rot = new THREE.Matrix4(), look = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3();
  const clip = new THREE.Vector4(), q = new THREE.Vector4(), vcam = new THREE.PerspectiveCamera();
  let busy = false, tick = 0;
  mesh.userData.dyn = true;
  mesh.onBeforeRender = (r, sc, camera) => {
    if (busy || mesh.userData.off) return;
    // 省显卡：反射隔一帧更新一次（玻璃里的倒影慢半拍看不出来）
    if ((tick++ & 1) && !mesh.userData.every) return;
    wpos.setFromMatrixPosition(mesh.matrixWorld); cpos.setFromMatrixPosition(camera.matrixWorld);
    rot.extractRotation(mesh.matrixWorld); normal.set(0, 0, 1).applyMatrix4(rot);
    view.subVectors(wpos, cpos); if (view.dot(normal) > 0) return;
    view.reflect(normal).negate().add(wpos);
    rot.extractRotation(camera.matrixWorld); look.set(0, 0, -1).applyMatrix4(rot).add(cpos);
    target.subVectors(wpos, look).reflect(normal).negate().add(wpos);
    vcam.position.copy(view); vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal); vcam.lookAt(target);
    vcam.near = camera.near; vcam.far = camera.far; vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix);
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    textureMatrix.multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse).multiply(mesh.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, wpos).applyMatrix4(vcam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = vcam.projectionMatrix.elements;
    q.x = (Math.sign(clip.x) + P[8]) / P[0]; q.y = (Math.sign(clip.y) + P[9]) / P[5]; q.z = -1; q.w = (1 + P[10]) / P[14];
    clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - 0.003; P[14] = clip.w;
    busy = true; mesh.visible = false;
    const prev = r.getRenderTarget(), sh = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    r.setRenderTarget(rt); r.clear(); r.render(sc, vcam);
    r.shadowMap.autoUpdate = sh; r.shadowMap.needsUpdate = nu;
    r.setRenderTarget(prev); mesh.visible = true; busy = false;
  };
  mesh.userData.dispose = () => rt.dispose();
  return mesh;
}
export class Stage {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020304);
    this.scene.fog = new THREE.FogExp2(0x0b0e10, 0.035);
    this.solids = [];              // 碰撞：[minX, minZ, maxX, maxZ]（室外的也在这里）
    this.fixtures = [];            // 灯具位置（点光源跟着最近的几个走）
    this.updaters = [];
    this.mats = {};
    this.ready = null;
  }
  box(w, h, d, mat, x, y, z, opts = {}) {
    const mn = Math.min(w, h, d);
    const r = BEVEL ? (opts.bevel ?? (mn >= 0.02 ? Math.min(0.012, mn * 0.18) : 0)) : 0;
    const m = new THREE.Mesh(r > 0.0015 ? roundedBox(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (opts.ry) m.rotation.y = opts.ry;
    m.castShadow = opts.cast !== false; m.receiveShadow = true;
    (opts.parent || this.scene).add(m);
    if (opts.solid) this.solids.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]);
    return m;
  }
  // 墙：按长度给贴图 repeat（一张图 = 1.6 m × 1.6 m）
  wall(x0, z0, x1, z1, h = 3, opts = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0), t = opts.t || 0.2;
    if (!opts.y0 && !opts.mat) (this.wallSegs || (this.wallSegs = [])).push([x0, z0, x1, z1]);   // 给墙角 AO 用
    const g = new THREE.BoxGeometry(len, h, t);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.6, uv.getY(i) * h / 1.6);
    const m = new THREE.Mesh(g, opts.mat || this.mats.wall);
    m.position.set((x0 + x1) / 2, (opts.y0 || 0) + h / 2, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    m.castShadow = true; m.receiveShadow = true;
    this.scene.add(m);
    // 墙裙（只贴在内侧两面）
    if (!opts.noWainscot && !opts.y0) {
      const wg = new THREE.BoxGeometry(len, 1.05, t + 0.02);
      const wu = wg.attributes.uv;
      for (let i = 0; i < wu.count; i++) wu.setXY(i, wu.getX(i) * len / 1.6, wu.getY(i));
      const wm = new THREE.Mesh(wg, this.mats.wainscot);
      wm.position.set(m.position.x, 0.525, m.position.z); wm.rotation.y = m.rotation.y;
      wm.receiveShadow = true;
      this.scene.add(wm);
      // 踢脚线（深色橡胶）+ 腰线压条：凸出墙面一点，接缝处有实在的明暗
      const strip = (hh, yy, dt, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(len, hh, t + dt), mat); b.position.set(m.position.x, yy, m.position.z); b.rotation.y = m.rotation.y; b.receiveShadow = true; b.userData.prop = true; this.scene.add(b); return b; };   // prop：不进光照贴图图集（加进去会让图集重排、旧 lightmap 哈希对不上），吃实时灯
      strip(0.1, 0.05, 0.05, this.mats.baseboard || this.mats.black);
      strip(0.035, 1.05, 0.045, this.mats.rail || this.mats.darkSteel);
      if (this.labTrim) {   // 序章专用（其他关卡不开）：腰线顶上一道更宽的浅色压条接住顶光 + 踢脚线顶唇，墙裙到白墙有层次地过渡
        strip(0.01, 1.0725, 0.06, this.mats.railCap || this.mats.rail);
        strip(0.008, 0.104, 0.056, this.mats.baseCap || this.mats.baseboard);
      }
    }
    if (opts.solid !== false) {
      const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
      this.solids.push([minX - t / 2, minZ - t / 2, maxX + t / 2, maxZ + t / 2]);
    }
    return m;
  }
  // 有门洞的墙：沿墙方向在 [a, b] 处开一个高 dh 的洞
  wallWithHole(x0, z0, x1, z1, a, b, dh = 2.15, h = 3, opts = {}) {
    const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    const P = s => [x0 + ux * s, z0 + uz * s];
    if (a > 0.01) this.wall(...P(0), ...P(a), h, opts);
    if (b < len - 0.01) this.wall(...P(b), ...P(len), h, opts);
    const top = this.wall(...P(a), ...P(b), h - dh, { ...opts, y0: dh, solid: false, noWainscot: true });
    return top;
  }
  // 吸顶格栅灯盘（发光面 + 一个点光源位置）
  troffer(x, z, y = 2.98, rot = 0, opts = {}) {
    const g = new THREE.Group();
    g.position.set(x, y, z); g.rotation.y = rot;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 1.22), this.mats.trofferFrame || this.mats.metalLight);   // 二轮：灯框压暗，和发光面拉开
    g.add(frame);
    // A线：原来只有闪烁那盏 clone，其余共用 M.tube；prologue.js 每帧逐灯写 emissiveIntensity，共用材质互相覆盖（power 差异失效、最后一盏定全场）→ 一律 clone
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 1.16), (opts.mat || this.mats.tube).clone());
    lens.rotation.x = Math.PI / 2; lens.position.y = -0.027;
    g.add(lens);
    // 抛物面格栅：挡掉一部分直射，斜着看不刺眼
    const louv = new THREE.Mesh(louverGeometry(), this.mats.louver || this.mats.metalLight); louv.position.y = -0.052; louv.userData.prop = true; g.add(louv);   // 同上：格栅不进图集
    if (this.labTrim) {   // 二轮：灯盘四周一圈深色罩裙（prop），灯盘从天花里“嵌”出来，不再是贴上去的白片
      const sk = this.mats.trofferFrame || this.mats.darkSteel;
      for (const [w, d, x, z] of [[0.66, 0.035, 0, -0.625], [0.66, 0.035, 0, 0.625], [0.035, 1.22, -0.325, 0], [0.035, 1.22, 0.325, 0]]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), sk); m.position.set(x, -0.012, z); m.userData.prop = true; m.receiveShadow = true; g.add(m);
      }
    }
    // 序章专用：灯盘周围天花上一圈很淡的光晕（灯盘 → 格栅 → 天花被照亮的三层亮度），闪烁的那盏不加
    if (this.labTrim && !opts.flicker) {
      if (!Stage._haloTex) { const c = canvas(128), q = c.getContext('2d'); const gr = q.createRadialGradient(64, 64, 6, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = gr; q.fillRect(0, 0, 128, 128); Stage._haloTex = new THREE.CanvasTexture(c); }
      const hm = new THREE.MeshBasicMaterial({ map: Stage._haloTex, color: opts.color || 0xe3efe6, transparent: true, opacity: 0.045 * Math.min(1, opts.power ?? 1), blending: THREE.AdditiveBlending, depthWrite: false });   // A线：天花灯过曝，光晕系数 0.07→0.045
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), hm); halo.rotation.x = Math.PI / 2; halo.position.y = 0.0185; halo.renderOrder = 1; halo.userData.prop = true; g.add(halo);
    }
    this.scene.add(g);
    const f = { pos: new THREE.Vector3(x, y - 0.45, z), color: opts.color || 0xe3efe6, power: opts.power ?? 1, lens, flicker: !!opts.flicker, zone: opts.zone || '' };
    this.fixtures.push(f);
    return f;
  }
}

// ---------------------------------------------------------------- build
export function buildPrologueSet(renderer, onProgress) {
  const S = new Stage(renderer);
  const scene = S.scene;
  const pm = new THREE.PMREMGenerator(renderer);
  // three r160 还没有 scene.environmentIntensity：反射环境的亮度只能在生成时定
  //   室内：RoomEnvironment（白房间 + 灯盘）整体压暗，只留下天花灯的高光轮廓
  //   室外：夜空（顶上暗蓝灰、地平线一点城市橘光），几乎不反光
  const roomEnv = new RoomEnvironment();
  roomEnv.traverse(o => { if (o.material) { const m = o.material; if (m.color) m.color.multiplyScalar(0.25); if (m.emissive) m.emissive.multiplyScalar(0.6); } });
  const envTex = pm.fromScene(roomEnv, 0.04).texture;
  const nightEnv = (() => {
    const s = new THREE.Scene();
    const g = new THREE.SphereGeometry(10, 32, 16);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) / 10;
      const sky = [0.010, 0.013, 0.020], hor = [0.035, 0.026, 0.018], gnd = [0.004, 0.004, 0.004];
      const c = y > 0 ? sky.map((v, k) => v + (hor[k] - v) * Math.pow(1 - y, 4)) : gnd.map((v, k) => v + (hor[k] - v) * Math.pow(1 + y, 6));
      col.set(c, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    return pm.fromScene(s, 0.02).texture;
  })();
  scene.environment = envTex;
  S.envIn = envTex; S.envOut = nightEnv;

  // ---- materials
  const wt = wallTextures(true), ft = floorTextures(true), ct = concreteTextures(), ct2 = concreteTextures([130, 134, 129]);
  const M = S.mats;
  M.wall = new THREE.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.8 });   // 二轮：法线再加强，砖缝凹凸   // 蛋壳光乳胶漆；审计：法线加强，砖缝有凹凸
  M.wainscot = new THREE.MeshStandardMaterial({ map: wainscotTexture(true), roughness: 0.36 });   // 审计：接一点灯盘高光，不再死绿平面
  ft.map.repeat.set(1 / 2.4, 1 / 2.4); ft.roughnessMap.repeat.copy(ft.map.repeat);
  M.floor = new THREE.MeshStandardMaterial({ map: ft.map, roughnessMap: ft.roughnessMap, color: 0x96a096, roughness: 1, metalness: 0, envMapIntensity: 0.38 });   // 二轮：贴图压暗为主，材质色/环境反射再收一档   // 二轮：烘焙亮度高，材质色再压一档   // 审计：1.5 斜看过曝成白瓷砖
  const ceil = ceilingTexture(); ceil.repeat.set(1 / 2.4, 1 / 2.4);   // 一张图 4×4 块板
  M.ceiling = new THREE.MeshStandardMaterial({ map: ceil, color: 0xd2d2ca, roughness: 0.95 });
  const tubeTex = trofferLensTexture();
  M.tube = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveMap: tubeTex, emissiveIntensity: 2.1, roughness: 0.4 });
  M.tubeDim = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xe8f2e4, emissiveMap: tubeTex, emissiveIntensity: 1.0 });
  M.metalLight = new THREE.MeshStandardMaterial({ color: 0xcfd2cc, roughness: 0.45, metalness: 0.6 });
  M.louver = new THREE.MeshStandardMaterial({ color: 0x565a54, roughness: 0.55, metalness: 0.3 });   // 二轮：格栅再压暗，格子对比拉满
  M.trofferFrame = new THREE.MeshStandardMaterial({ color: 0x777c76, roughness: 0.42, metalness: 0.55 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0x8d9290, roughness: 0.32, metalness: 0.85 });
  M.darkSteel = new THREE.MeshStandardMaterial({ color: 0x3d4140, roughness: 0.4, metalness: 0.8 });
  M.door = new THREE.MeshStandardMaterial({ color: 0x6d7a72, roughness: 0.5, metalness: 0.25 });   // 审计：金属度高在暗处=纯黑门洞
  M.formica = new THREE.MeshStandardMaterial({ color: 0xece9df, roughness: 0.25, metalness: 0 });
  M.whiteLine = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x222222, roughness: 0.4 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x111213, roughness: 0.6 });
  M.plastic = new THREE.MeshStandardMaterial({ color: 0xbdb5a2, roughness: 0.5 });
  M.woodVeneer = new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.55 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.32, envMapIntensity: 2.4, depthWrite: false });
  M.concrete = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.86 });
  ct2.map.repeat.set(0.25, 0.25); ct2.normalMap.repeat.set(0.25, 0.25);
  M.exterior = new THREE.MeshStandardMaterial({ map: ct2.map, normalMap: ct2.normalMap, color: 0xdedbd2, roughness: 0.7 });
  // 审计：布草/帆布/木纹原来纯色方盒，给三张程序纹理（折痕+蓝条纹 / 织纹+接缝+字样 / 横向木纹）
  const auditTex = (w, h, draw) => { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); return tex(c); };
  M.linen = new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.95, map: auditTex(256, 128, (g, w, h) => {
    g.fillStyle = '#e6e9ec'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 15) { g.fillStyle = 'rgba(92,104,118,.62)'; g.fillRect(0, y, w, 3.5); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(0, y + 3.5, w, 2); g.fillStyle = 'rgba(150,162,176,.35)'; g.fillRect(0, y + 6, w, 4); }   // 二轮：折痕阴影/高光加深
    g.fillStyle = '#2c4a7e'; g.fillRect(0, h - 26, w, 8); g.fillRect(0, h - 14, w, 3);
    for (let x = 0; x < w; x += 18) { const gr = g.createLinearGradient(x, 0, x + 18, 0); gr.addColorStop(0, 'rgba(90,102,116,.34)'); gr.addColorStop(0.5, 'rgba(255,255,255,.20)'); gr.addColorStop(1, 'rgba(90,102,116,.34)'); g.fillStyle = gr; g.fillRect(x, 0, 18, h); }   // 二轮：竖向布褶
    g.strokeStyle = 'rgba(70,84,104,.7)'; g.lineWidth = 1.6; g.setLineDash([7, 5]); g.beginPath(); g.moveTo(0, h - 32); g.lineTo(w, h - 32); g.stroke(); g.setLineDash([]);   // 缝线
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(140,150,160,${0.05 + (i % 7) * 0.01})`; g.fillRect((i * 37) % w, (i * 53) % h, 3, 1); }
  }) });
  M.canvasCart = new THREE.MeshStandardMaterial({ color: 0xb8bcb0, roughness: 0.92, side: THREE.DoubleSide, map: auditTex(256, 256, (g, w, h) => {
    g.fillStyle = '#a8ada0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 3) { g.fillStyle = i % 6 ? 'rgba(56,62,52,.34)' : 'rgba(235,238,224,.24)'; g.fillRect(i, 0, 1.4, h); g.fillRect(0, i, w, 1.4); }   // 二轮：帆布织纹加深
    g.strokeStyle = 'rgba(60,64,56,.8)'; g.lineWidth = 3; g.strokeRect(10, 10, w - 20, h - 20);
    g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeRect(20, 20, w - 40, h - 40); g.setLineDash([]);
    g.fillStyle = 'rgba(50,56,50,.75)'; g.font = 'bold 26px Arial'; g.textAlign = 'center';
    g.fillText('LAUNDRY', w / 2, h / 2 - 8); g.font = 'bold 15px Arial'; g.fillText('HAWKINS NATL LAB', w / 2, h / 2 + 20);
    for (let i = 0; i < 14; i++) { const x = (i * 61) % w; g.fillStyle = 'rgba(72,70,52,.30)'; g.fillRect(x, h - 52 - (i % 4) * 11, 30, 52); }
    g.fillStyle = 'rgba(120,118,96,.55)'; g.fillRect(28, 34, 52, 44); g.strokeStyle = 'rgba(60,64,54,.8)'; g.setLineDash([6, 4]); g.strokeRect(32, 38, 44, 36); g.setLineDash([]);   // 二轮：补丁
    for (let x = 0; x < w; x += 26) { const gr = g.createLinearGradient(x, 0, x + 26, 0); gr.addColorStop(0, 'rgba(52,58,48,.30)'); gr.addColorStop(0.5, 'rgba(255,255,246,.10)'); gr.addColorStop(1, 'rgba(52,58,48,.30)'); g.fillStyle = gr; g.fillRect(x, 0, 26, h); }   // 袋身竖褶
  }) });
  M.woodVeneer.map = auditTex(256, 128, (g, w, h) => {
    g.fillStyle = '#6b4c32'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { const k = Math.sin(y * 0.55) * 0.5 + Math.sin(y * 0.13 + 2) * 0.5; g.fillStyle = k > 0 ? `rgba(168,118,70,${k * 0.55})` : `rgba(38,24,14,${-k * 0.62})`; g.fillRect(0, y, w, 2); }   // 二轮：木纹对比拉满
    for (let i = 1; i < 4; i++) { const y = i * h / 4; g.fillStyle = 'rgba(26,16,9,.85)'; g.fillRect(0, y - 2, w, 4); g.fillStyle = 'rgba(190,140,92,.35)'; g.fillRect(0, y + 2, w, 2); }   // 二轮：四块木条拼缝（长椅/桌面读得出是木条）
    for (const [x, y] of [[52, 30], [178, 62], [96, 104], [222, 22]]) { g.strokeStyle = 'rgba(34,20,11,.75)'; for (let r = 3; r < 12; r += 3) { g.beginPath(); g.ellipse(x, y, r * 1.7, r, 0, 0, TAU); g.stroke(); } }   // 木节
  });
  // 二轮：门面专用贴图（凹板/铰链锈痕/踢脚蹭痕/水痕/铆钉），所有 M.door 的门一眼有身份
  const doorTex = auditTex(256, 512, (g, w, h) => {
    const R = lrng(6113);
    g.fillStyle = '#5d6e64'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) { g.fillStyle = `rgba(${R() < 0.5 ? '235,240,232' : '30,40,34'},${0.03 + R() * 0.05})`; g.fillRect(x, 0, 1.4, h); }   // 竖向拉丝
    for (const [y0, y1] of [[36, 238], [272, 452]]) {   // 上下两块凹板
      g.strokeStyle = 'rgba(24,32,27,.85)'; g.lineWidth = 5; g.strokeRect(30, y0, w - 60, y1 - y0);
      g.strokeStyle = 'rgba(225,232,222,.34)'; g.lineWidth = 2.5; g.strokeRect(37, y0 + 7, w - 74, y1 - y0 - 14);
      g.fillStyle = 'rgba(255,255,250,.05)'; g.fillRect(40, y0 + 10, w - 80, (y1 - y0) * 0.4);
    }
    for (const y of [70, 256, 430]) { const gr = g.createLinearGradient(0, y, 0, y + 120); gr.addColorStop(0, 'rgba(122,72,36,.55)'); gr.addColorStop(1, 'rgba(122,72,36,0)'); g.fillStyle = gr; g.fillRect(2, y, 13, 120); }   // 铰链侧锈水
    for (let i = 0; i < 9; i++) { const x = R() * w, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(52,50,36,${0.10 + R() * 0.14})`); gr.addColorStop(1, 'rgba(52,50,36,0)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + R() * 9, h); }
    g.lineCap = 'round';
    for (let i = 0; i < 42; i++) { const x = R() * w, y = h - 8 - R() * 74, L = 8 + R() * 42; g.strokeStyle = `rgba(14,14,12,${0.25 + R() * 0.4})`; g.lineWidth = 1.4 + R() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + (R() - 0.5) * 8); g.stroke(); }   // 踢脚蹭痕
    g.fillStyle = 'rgba(16,20,17,.5)'; g.fillRect(0, h - 16, w, 16);
    for (let y = 18; y < h; y += 42) for (const x of [13, w - 13]) { g.fillStyle = '#39423c'; g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); g.fillStyle = 'rgba(230,236,228,.5)'; g.beginPath(); g.arc(x - 1.2, y - 1.2, 1.5, 0, TAU); g.fill(); }   // 铆钉
  });
  M.door.map = doorTex; M.door.color.setHex(0xffffff); M.door.roughness = 0.58; M.door.metalness = 0.18;
  M.doorDark = new THREE.MeshStandardMaterial({ map: doorTex, color: 0x8f9a92, roughness: 0.62, metalness: 0.22 });   // 维修门更脏一档
  const rustTex = auditTex(128, 256, (g, w, h) => {   // 镀锌锈钢：竖向锈 streak + 锌花
    const R = lrng(7337);
    g.fillStyle = '#7d837e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${150 + R() * 60 | 0},${156 + R() * 55 | 0},${148 + R() * 45 | 0},${0.12 + R() * 0.2})`; g.beginPath(); g.arc(R() * w, R() * h, 2 + R() * 7, 0, TAU); g.fill(); }
    for (let i = 0; i < 46; i++) { const x = R() * w, y = R() * h * 0.7, L = 30 + R() * 150, gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, `rgba(128,74,38,${0.35 + R() * 0.4})`); gr.addColorStop(1, 'rgba(128,74,38,0)'); g.fillStyle = gr; g.fillRect(x, y, 1.5 + R() * 5, L); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(40,38,32,${R() * 0.35})`; g.fillRect(R() * w, R() * h, 1.6, 1.6); }
  });
  M.rustSteel = new THREE.MeshStandardMaterial({ map: rustTex, roughness: 0.6, metalness: 0.42 });
  M.poleSteel = new THREE.MeshStandardMaterial({ map: rustTex, color: 0x7e8882, roughness: 0.62, metalness: 0.4 });
  M.palletWood = new THREE.MeshStandardMaterial({ roughness: 0.92, map: auditTex(256, 128, (g, w, h) => {
    const R = lrng(5519); g.fillStyle = '#8a6f4c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5; i++) { const y = i * h / 5, v = (R() - 0.5) * 36; g.fillStyle = `rgba(${138 + v | 0},${111 + v | 0},${76 + v | 0},.9)`; g.fillRect(0, y + 2, w, h / 5 - 4);
      for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(70,50,30,${0.2 + R() * 0.35})`; g.lineWidth = 1 + R(); const yy = y + 3 + R() * (h / 5 - 6); g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(w * 0.3, yy + (R() - 0.5) * 5, w * 0.7, yy + (R() - 0.5) * 5, w, yy); g.stroke(); } }
    g.fillStyle = 'rgba(24,18,12,.9)'; for (let i = 1; i < 5; i++) g.fillRect(0, i * h / 5 - 2, w, 4);
  }) });
  M.bark = new THREE.MeshStandardMaterial({ roughness: 0.96, map: auditTex(128, 256, (g, w, h) => {
    const R = lrng(9029); g.fillStyle = '#4a3826'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { const x = R() * w; g.strokeStyle = R() < 0.5 ? `rgba(24,16,10,${0.4 + R() * 0.4})` : `rgba(122,96,64,${0.3 + R() * 0.4})`; g.lineWidth = 1.5 + R() * 4; g.beginPath(); g.moveTo(x, -6); g.bezierCurveTo(x + (R() - 0.5) * 18, h * 0.33, x + (R() - 0.5) * 18, h * 0.66, x + (R() - 0.5) * 10, h + 6); g.stroke(); }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(74,96,52,${0.25 + R() * 0.4})`; g.beginPath(); g.arc(R() * w, R() * h, 3 + R() * 9, 0, TAU); g.fill(); }   // 青苔
  }) });
  M.safetyYellow = new THREE.MeshStandardMaterial({ color: 0xc79a1e, roughness: 0.48, metalness: 0.3 });
  M.redPaint = new THREE.MeshStandardMaterial({ color: 0x8e1f18, roughness: 0.42, metalness: 0.25 });
  M.brass = new THREE.MeshStandardMaterial({ color: 0x93763c, roughness: 0.35, metalness: 0.75 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  M.baseboard = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.55 });
  M.rail = new THREE.MeshStandardMaterial({ color: 0x3c4a45, roughness: 0.45 });
  M.railCap = new THREE.MeshStandardMaterial({ color: 0x6e8279, roughness: 0.4 });
  M.baseCap = new THREE.MeshStandardMaterial({ color: 0x2e3336, roughness: 0.45 });
  S.labTrim = true;
  { const wr = wearTextures(); for (const m of [M.plastic, M.formica]) { m.map = wr.map; m.roughnessMap = wr.rough; } }
  M.formica.map = formicaTexture(); M.formica.color.setHex(0xd4d0c2); M.formica.roughness = 0.34;   // 桌面压暗一档 + 自己的纹理（粗糙度图仍用磨损图）
  roomAO(M.wall, S, 3); roomAO(M.wainscot, S, 3);
  // ==== 二轮大改布景 helpers：新加小道具一律 userData.prop=true（不进光照贴图图集、图集哈希不变），不加 solids ====
  const DR = lrng(20270101);
  const pb = (w, h, d, mat, x, y, z, o = {}) => { const m = S.box(w, h, d, mat, x, y, z, { cast: !!o.cast, bevel: o.bevel ?? 0, parent: o.parent, ry: o.ry }); m.userData.prop = true; if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz; return m; };
  const cyl = (r0, r1, len, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, o.seg || 12, 1, !!o.open), mat); m.position.set(x, y, z); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); m.castShadow = !!o.cast; m.receiveShadow = true; m.userData.prop = true; (o.parent || scene).add(m); return m; };
  const plane = (w, h, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); m.receiveShadow = true; m.renderOrder = o.ro ?? 2; m.userData.prop = true; (o.parent || scene).add(m); return m; };
  const ring = (r, tube, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 28), mat); m.position.set(x, y, z); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); m.receiveShadow = true; m.userData.prop = true; (o.parent || scene).add(m); return m; };
  const ball = (r, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat); m.position.set(x, y, z); if (o.s) m.scale.set(...o.s); m.castShadow = !!o.cast; m.receiveShadow = true; m.userData.prop = true; (o.parent || scene).add(m); return m; };
  const ctex = (w, h, draw) => { const c = canvas(w, h), g = c.getContext('2d'); draw(g, w, h); const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  const decalMat = (t, op = 1) => new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: op, roughness: 0.94, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const signTex = (lines, o = {}) => ctex(o.w || 512, o.h || 160, (g, w, h) => {
    g.fillStyle = o.bg || '#e8e2cf'; g.fillRect(0, 0, w, h);
    g.strokeStyle = o.fg || '#26313c'; g.lineWidth = Math.max(6, h * 0.05); g.strokeRect(9, 9, w - 18, h - 18);
    g.fillStyle = o.fg || '#26313c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((ln, i) => { g.font = ln[1] || 'bold 54px Arial'; const k = Math.min(1, w * 0.88 / Math.max(1, g.measureText(ln[0]).width)); g.save(); g.translate(w / 2, h * (i + 0.5) / lines.length); g.scale(k, 1); g.fillText(ln[0], 0, 0); g.restore(); });
    for (let i = 0; i < 320; i++) { g.fillStyle = `rgba(72,62,42,${DR() * 0.14})`; g.fillRect(DR() * w, DR() * h, 2.4, 2.4); }
    const gr = g.createLinearGradient(0, h, 0, h * 0.55); gr.addColorStop(0, 'rgba(60,54,38,.34)'); gr.addColorStop(1, 'rgba(60,54,38,0)'); g.fillStyle = gr; g.fillRect(0, h * 0.55, w, h * 0.45);
  });
  const signPlate = (lines, w, h, x, y, z, o = {}) => {
    plane(w + 0.035, h + 0.035, M.darkSteel, x, y, z, { ry: o.ry || 0, rx: o.rx || 0, ro: 1, parent: o.parent });
    const off = 0.014, ry = o.ry || 0;
    return plane(w, h, new THREE.MeshStandardMaterial({ map: signTex(lines, o), roughness: 0.55 }), x + Math.sin(ry) * off, y, z + Math.cos(ry) * off, { ry, rx: o.rx || 0, parent: o.parent });
  };

  // =====================================================================
  //  室内
  // =====================================================================
  const H = 3;
  const interior = new THREE.Group(); scene.add(interior);
  // 地 / 天花：整块覆盖，墙把它切成房间
  const floorG = new THREE.PlaneGeometry(17.6, 18.3); floorG.rotateX(-Math.PI / 2);
  const fuv = floorG.attributes.uv; for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * 17.6, fuv.getY(i) * 18.3);
  const floor = new THREE.Mesh(floorG, M.floor); floor.position.set(5.6, 0, 1.95); floor.receiveShadow = true; scene.add(floor);
  const ceilG = new THREE.PlaneGeometry(17.6, 18.3); ceilG.rotateX(Math.PI / 2);
  const cuv = ceilG.attributes.uv; for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 17.6, cuv.getY(i) * 18.3);
  const ceiling = new THREE.Mesh(ceilG, M.ceiling); ceiling.position.set(5.6, H, 1.95); scene.add(ceiling);

  // ---- 试验室 x[-3,3] z[-2.5,2.5] ； 控制室 z[-6,-2.5]
  S.wall(-3, -6, -3, 2.5); S.wall(-3, 2.5, 3, 2.5);                         // 西 / 南
  S.wall(-3, -6, 3, -6);                                                    // 控制室北
  S.wall(3, -6, 3, -2.5);                                                    // 控制室东
  S.wallWithHole(3, -2.5, 3, 2.5, 2.9, 3.9);                                // 试验室东墙，门洞 z∈[0.4,1.4]
  // 观察窗墙（z = -2.5）：窗台以下、窗顶以上是墙，中间是玻璃
  S.wall(-3, -2.5, -2.1, -2.5); S.wall(2.1, -2.5, 3, -2.5);
  S.wall(-2.1, -2.5, 2.1, -2.5, 0.95, { solid: true, noWainscot: true });
  S.wall(-2.1, -2.5, 2.1, -2.5, H - 2.25, { y0: 2.25, solid: false, noWainscot: true });
  // 观察玻璃：平面反射（试验室这边的人、灯盘、红光会映在玻璃上），同时还能看见后面暗着的控制室
  const glass = makeReflectiveGlass(renderer, 4.2, 1.3);
  glass.position.set(0, 1.6, -2.5); glass.renderOrder = 2; scene.add(glass);
  S.solids.push([-2.1, -2.6, 2.1, -2.4]);
  // 窗框
  for (const [w, h, x, y] of [[4.3, 0.07, 0, 0.95], [4.3, 0.07, 0, 2.25], [0.07, 1.35, -2.12, 1.6], [0.07, 1.35, 2.12, 1.6], [0.05, 1.3, 0, 1.6]]) S.box(w, h, 0.14, M.darkSteel, x, y, -2.5, { cast: false });
  // 玻璃密封胶条（黑橡胶，嵌在窗框内沿、玻璃靠试验室一侧）+ 窗台压板：全部是小道具，不进光照贴图图集
  { const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { cast: false, bevel: 0 }); m.userData.prop = true; return m; };
    for (const [x0, x1] of [[-2.085, -0.025], [0.025, 2.085]]) {
      const cx = (x0 + x1) / 2, w = x1 - x0;
      pb(w, 0.012, 0.02, M.rubber, cx, 0.991, -2.49); pb(w, 0.012, 0.02, M.rubber, cx, 2.209, -2.49);
      pb(0.012, 1.218, 0.02, M.rubber, x0 + 0.006, 1.6, -2.49); pb(0.012, 1.218, 0.02, M.rubber, x1 - 0.006, 1.6, -2.49);
    }
    pb(4.3, 0.025, 0.1, M.darkSteel, 0, 0.9625, -2.38);
  }
  // 玻璃下沿的红色反光带（00C 里扫过去一下，平时看不见）
  const redSweepMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const redSweep = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.16), redSweepMat);
  redSweep.position.set(-2, 1.05, -2.48); redSweep.renderOrder = 3; scene.add(redSweep);

  // 试验室门：东墙门洞，铰链在 z = 0.4，向走廊里开
  const doorPivot = new THREE.Group(); doorPivot.position.set(3, 0, 0.4); scene.add(doorPivot);
  const testDoor = S.box(0.06, 2.12, 1.0, M.door, 0.04, 1.06, 0.5, { parent: doorPivot });
  S.box(0.04, 0.3, 0.2, M.glass, 0.075, 1.6, 0.5, { parent: doorPivot, cast: false });
  S.box(0.08, 0.04, 0.14, M.steel, 0.1, 1.0, 0.85, { parent: doorPivot });     // 门把手
  // 门关着时的实体由 prologue.js 的 dynSolids 按门的开合加进来（这里不放：门开着时门洞必须能过人）
  const doorSolid = [2.9, 0.4, 3.1, 1.4];

  // 桌子（白色富美家台面，钢腿）：滑槽沿 x，白线在 x = 0.1，挡块在 x = 0.46
  const table = new THREE.Group(); table.position.set(0, 0, 0.15); scene.add(table);
  S.box(1.7, 0.04, 0.95, M.formica, 0, 0.74, 0, { parent: table });   // 烘焙面：倒角保持默认，改了会让光照贴图图集重排（哈希失配）
  M.tableApron = M.tableApron || new THREE.MeshStandardMaterial({ color: 0x5f6461, roughness: 0.45, metalness: 0.5 });   // r2：裙板从深钢 0x3d4140 提亮（只换材质，几何 / 图集不变）
  S.box(1.7, 0.06, 0.95, M.tableApron, 0, 0.7, 0, { parent: table, cast: false });
  for (const [x, z] of [[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]]) S.box(0.04, 0.7, 0.04, M.steel, x, 0.35, z, { parent: table });
  S.solids.push([-0.85, -0.33, 0.85, 0.63]);
  contactBlob(table, 2.2, 1.4, 0, 0.003, 0, 0.62);
  // 桌面铝封边（T 型包边，一圈高光把台面和钢裙板分开）+ 两侧 / 后侧横撑 + 调平脚：小道具，不动上面的烘焙面
  { M.edgeBand = M.edgeBand || new THREE.MeshStandardMaterial({ color: 0xbfc2bc, roughness: 0.36, metalness: 0.35 });   // r2：metalness 0.8 反射暗环境 = 黑框 → 0.35，铝灰
    const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { parent: table, cast: false, bevel: 0 }); m.userData.prop = true; return m; };
    for (const z of [-0.477, 0.477]) pb(1.708, 0.044, 0.004, M.edgeBand, 0, 0.74, z);   // r2：封边厚 9 mm → 4 mm
    for (const x of [-0.852, 0.852]) pb(0.004, 0.044, 0.95, M.edgeBand, x, 0.74, 0);
    for (const x of [-0.8, 0.8]) pb(0.025, 0.025, 0.8, M.steel, x, 0.13, 0);              // 侧横撑
    pb(1.56, 0.025, 0.025, M.steel, 0, 0.13, -0.42);                                     // 后横撑（前面留给坐的人放腿）
    for (const [x, z] of [[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]]) pb(0.05, 0.012, 0.05, M.rubber, x, 0.006, z);   // 调平脚
  }
  // 滑槽：两条钢轨（审计：专用材质，M.steel 金属度 0.85 在暗环境反射=两条黑线）
  M.railSteel = M.railSteel || new THREE.MeshStandardMaterial({ color: 0xb9beb9, roughness: 0.38, metalness: 0.35 });
  { const slot = S.box(1.2, 0.004, 0.09, M.darkSteel, -0.05, 0.7615, 0, { parent: table, cast: false }); slot.userData.prop = true; }   // 槽底衬板，滑轨读得出来
  for (const z of [-0.07, 0.07]) S.box(1.2, 0.012, 0.012, M.railSteel, -0.05, 0.766, z, { parent: table, cast: false });
  const whiteLine = S.box(0.02, 0.002, 0.3, M.whiteLine, 0.1, 0.761, 0, { parent: table, cast: false });
  // 滑槽两端的压板座（螺丝固定）+ 槽边的刻度尺：让滑槽像装在桌上的实验装置，不是贴上去的两根黑线
  { const pb = (w, h, d, mat, x, y, z) => { const m = S.box(w, h, d, mat, x, y, z, { parent: table, cast: false }); m.userData.prop = true; return m; };
    for (const x of [-0.665, 0.565]) { pb(0.035, 0.022, 0.2, M.darkSteel, x, 0.771, 0);
      for (const z of [-0.075, 0.075]) { const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 8), M.steel); sc.position.set(x, 0.7835, z); sc.userData.prop = true; table.add(sc); } }
    const rc = canvas(1024, 32), rg = rc.getContext('2d');
    rg.fillStyle = '#e4e0d2'; rg.fillRect(0, 0, 1024, 32); rg.fillStyle = '#26282a';
    for (let i = 0; i <= 120; i++) { const x = 4 + i * (1016 / 120), L = i % 10 ? (i % 5 ? 8 : 13) : 18; rg.fillRect(x - 0.6, 0, 1.2, L); if (!(i % 10)) { rg.font = 'bold 10px "Courier New", monospace'; rg.textAlign = 'center'; rg.fillText(String(i), x, 29); } }
    grime(rg, 1024, 32, 0.05, lrng(3301));
    const ruler = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.028), new THREE.MeshStandardMaterial({ map: tex(rc), roughness: 0.55 }));
    ruler.rotation.x = -Math.PI / 2; ruler.position.set(-0.05, 0.7604, 0.115); ruler.userData.prop = true; ruler.receiveShadow = true; table.add(ruler);
  }
  const stopper = S.box(0.04, 0.05, 0.2, M.darkSteel, 0.5, 0.785, 0, { parent: table });
  // 钢制滑块（试验物）
  const slider = S.box(0.12, 0.07, 0.1, M.railSteel, -0.42, 0.795, 0, { parent: table });   // 审计：同滑轨材质，不再是黑块
  // 水杯（玻璃 + 水面）
  const cup = new THREE.Group(); cup.position.set(0.55, 0.76, 0.3); table.add(cup);
  const cupGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.1, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xdfe8ea, transparent: true, opacity: 0.3, roughness: 0.05, envMapIntensity: 2, side: THREE.DoubleSide, depthWrite: false }));
  cupGlass.position.y = 0.05; cup.add(cupGlass);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), new THREE.MeshStandardMaterial({ color: 0x9fb6bc, roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.75, envMapIntensity: 2.5 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.07; cup.add(water);
  // 记录纸（桌角，会被风吹得翻起来）
  const papers = [];
  for (let i = 0; i < 4; i++) {
    const paperTex = auditTex(128, 170, (g, w, h) => {   // 审计：记录纸原来纯白板
      g.fillStyle = '#ddd8c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a4c48'; g.font = 'bold 9px Arial'; g.fillText('TRIAL LOG — 011', 8, 14);
      g.strokeStyle = 'rgba(90,95,90,.65)'; g.lineWidth = 1;
      for (let y = 26; y < h - 8; y += 11) { g.beginPath(); g.moveTo(8, y); g.lineTo(w - 8, y); g.stroke(); }
      for (const x of [38, 68, 98]) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x, h - 10); g.stroke(); }
      g.fillStyle = 'rgba(40,42,40,.8)'; g.font = '8px "Courier New",monospace';
      for (let r = 0; r < 9; r++) g.fillText(String(120 + r * 17), 12, 35 + r * 11);
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.28), new THREE.MeshStandardMaterial({ map: paperTex, color: 0xd8d2c2, roughness: 0.9, side: THREE.DoubleSide }));
    p.rotation.x = -Math.PI / 2; p.position.set(-0.62 + i * 0.006, 0.763 + i * 0.001, 0.26 - i * 0.01);
    p.rotation.z = (rnd() - 0.5) * 0.2; table.add(p); papers.push(p);
  }
  // 椅子（十一的）：坐面中心 (0, 0.45, 0.95)
  const chair = new THREE.Group(); chair.position.set(0, 0, 0.98); scene.add(chair);
  //   70 年代钢管椅：塑料座板（大倒角接高光）压在深色钢底板上（两层），靠背微后仰、由两根钢管立柱托着；
  //   圆管椅腿 + 侧向 / 后向横撑 + 橡胶脚垫。椅子整组是 dyn，不进光照贴图
  // r2：座板不再用 M.plastic（灯下惨白）→ 暖灰 0xa69e8b；靠背改浅色塑料壳（微弧 + 顶沿高光唇边），去掉深色大衬板
  M.chairSeat = M.chairSeat || new THREE.MeshStandardMaterial({ color: 0x7e6f55, roughness: 0.62, map: M.plastic.map, roughnessMap: M.plastic.roughnessMap });
  M.chairShell = M.chairShell || new THREE.MeshStandardMaterial({ color: 0xa99c80, roughness: 0.46, map: M.plastic.map });
  M.chairLip = M.chairLip || new THREE.MeshStandardMaterial({ color: 0xe4dece, roughness: 0.22 });
  S.box(0.44, 0.032, 0.42, M.chairSeat, 0, 0.454, 0, { parent: chair, bevel: 0.014 });            // 座板，顶面 0.47
  S.box(0.40, 0.018, 0.38, M.darkSteel, 0, 0.429, 0, { parent: chair, bevel: 0.006 });          // 钢底板
  { const back = new THREE.Group(); back.position.set(0, 0.77, 0.215); back.rotation.x = 0.1; chair.add(back);
    const bend = x => -((x / 0.21) ** 2) * 0.02;                                                    // 两侧往坐的人那边包 2 cm
    const sg = new THREE.BoxGeometry(0.42, 0.26, 0.022, 12, 1, 1), P = sg.attributes.position;
    for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) + bend(P.getX(i)));
    sg.computeVertexNormals();
    const shell = new THREE.Mesh(sg, M.chairShell); shell.castShadow = shell.receiveShadow = true; back.add(shell);   // 靠背：浅色塑料壳
    const pts = []; for (let i = 0; i <= 8; i++) { const x = -0.21 + i * 0.0525; pts.push(new THREE.Vector3(x, 0.13, bend(x))); }
    const lip = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0085, 8), M.chairLip); lip.castShadow = true; back.add(lip);   // 顶沿圆唇：接一道高光
  }
  S.box(0.30, 0.035, 0.008, M.steel, 0, 0.7, 0.232, { parent: chair, bevel: 0.002 }).rotation.x = 0.1;   // 靠背下沿的钢托条（代替原来的深色大衬板）
  contactBlob(chair, 0.82, 0.76, 0, 0.003, 0, 0.68);
  { const tube = (r, len, mat, x, y, z, ax = 'y', tilt = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat); m.position.set(x, y, z);
      if (ax === 'x') m.rotation.z = Math.PI / 2; else if (ax === 'z') m.rotation.x = Math.PI / 2; else m.rotation.x = tilt;
      m.castShadow = true; m.receiveShadow = true; chair.add(m); return m; };
    for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) { tube(0.0115, 0.42, M.steel, x, 0.21, z); tube(0.014, 0.014, M.rubber, x, 0.007, z); }
    for (const x of [-0.2, 0.2]) tube(0.008, 0.36, M.steel, x, 0.15, 0, 'z');                  // 侧横撑
    tube(0.008, 0.4, M.steel, 0, 0.12, 0.18, 'x');                                              // 后横撑
    for (const x of [-0.19, 0.19]) tube(0.011, 0.42, M.steel, x, 0.65, 0.222, 'y', 0.1);       // 靠背立柱
  }
  // 布伦纳那边的脑电仪推车：米色机箱 + 弧面 CRT + 一束线缆垂到地上
  const PM = labifyProps(propMaterials()), leds0 = [];   // 序章专用：面板标签 / VU 表 / 指示灯分档 / CRT 后壳（act1 不调用）
  const eegCart = new THREE.Group(); eegCart.position.set(-2.3, 0, 0.9); scene.add(eegCart);
  S.box(0.6, 0.06, 0.5, M.steel, 0, 0.1, 0, { parent: eegCart });
  S.box(0.58, 0.72, 0.46, PM.beige, 0, 0.5, 0, { parent: eegCart, solid: false, bevel: 0.03 });
  { const _p = rackPanel(PM, 0.56, 0.2, 'knobs'); _p.position.set(0, 0.72, 0.232); eegCart.add(_p); }
  { const _p = rackPanel(PM, 0.56, 0.16, 'meters'); _p.position.set(0, 0.48, 0.232); eegCart.add(_p); }
  for (const [x, z] of [[-0.26, -0.21], [0.26, -0.21], [-0.26, 0.21], [0.26, 0.21]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), M.rubber); w.rotation.z = Math.PI / 2; w.position.set(x, 0.035, z); eegCart.add(w); }
  S.solids.push([-2.6, 0.65, -2.0, 1.15]);
  contactBlob(eegCart, 1.02, 0.9, 0, 0.003, 0, 0.72);
  const eeg = makeCRT('eeg');
  const eegMon = crtMonitor(PM, new THREE.MeshBasicMaterial({ map: eeg.tex, toneMapped: false }), { w: 0.46, h: 0.38, d: 0.42 });
  eegMon.position.set(0, 0.86, 0.02); eegCart.add(eegMon);
  eegCart.rotation.y = 0.9;
  eegCart.updateMatrixWorld(true);
  // 电极线：推车侧面垂下来，绕到椅子后腿
  for (let k = 0; k < 3; k++) cable(scene, PM, eegCart.localToWorld(V3(0.29, 0.62 - k * 0.05, 0.1 - k * 0.04)), V3(-0.25 + k * 0.05, 0.02, 1.05 + k * 0.06), 0.35, [PM.cable, PM.cableG, PM.cableR][k], 0.004);
  // 墙上：挂钟（20:22）、标牌、监控摄像头、喇叭
  const clockMap = clockTextureHD(8, 22);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.4 }));
  clock.position.set(-2.88, 2.35, -0.6); clock.rotation.y = Math.PI / 2; scene.add(clock);   // 旧的 0.17 m 表盘（烘焙面，尺寸不能改）：藏在下面的新表壳里
  // 新挂钟：Ø 0.40 m 表壳（黑色胶木圈 + 前唇）、高清表盘、一层很淡的玻璃罩；都是小道具，不进图集
  { const cg = new THREE.Group(); cg.position.set(-2.9, 2.35, -0.6); cg.rotation.y = Math.PI / 2; scene.add(cg);
    const bez = new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.35, metalness: 0.1 });
    const mk = (geo, mat, z, o = {}) => { const m = new THREE.Mesh(geo, mat); m.position.z = z; m.userData.prop = true; m.castShadow = !!o.cast; m.receiveShadow = true; if (o.rx) m.rotation.x = o.rx; if (o.ro) m.renderOrder = o.ro; cg.add(m); return m; };
    mk(new THREE.CylinderGeometry(0.205, 0.2, 0.045, 48, 1, true), bez, 0.0225, { rx: Math.PI / 2, cast: true });
    mk(new THREE.TorusGeometry(0.2, 0.009, 8, 48), bez, 0.044);
    mk(new THREE.CircleGeometry(0.197, 48), new THREE.MeshStandardMaterial({ map: clockMap, roughness: 0.55 }), 0.033);
    mk(new THREE.CircleGeometry(0.197, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0.05, envMapIntensity: 1.5, depthWrite: false }), 0.041, { ro: 2 });
  }
  // 标牌：刻字塑料铭牌 + 后面一块深色底板（露出一圈厚度）
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'TEST ROOM 3' }], { w: 1024, h: 250, font: 'bold 120px Arial', bw: 0.055, ba: 0.45, frame: 0.07 }), roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  sign.position.set(-2.89, 2.0, 1.4); sign.rotation.y = Math.PI / 2; scene.add(sign);   // 必须留在 -2.89：挪 4 mm 会改 chart 取整 → 图集哈希变（r1 的 -2.886 就是 stale 原因之一）
  { M.signBack = M.signBack || new THREE.MeshStandardMaterial({ color: 0x8f918b, roughness: 0.45, metalness: 0.55 });   // 铝色底板（不再是深色细边，远看不会断成黑线）
    const m = S.box(0.004, 0.23, 0.91, M.signBack, -2.8935, 2.0, 1.4, { cast: false, bevel: 0 }); m.userData.prop = true; }
  // 墙上的实验室细节（适量）：门边的电灯开关、墙裙上两个插座、西墙顶上一根镀锌穿线管 + 管卡 + 一段下到接线盒的立管
  { M.plate = M.plate || new THREE.MeshStandardMaterial({ color: 0xd8d0bc, roughness: 0.42 });
    M.conduit = M.conduit || new THREE.MeshStandardMaterial({ color: 0x46524a, roughness: 0.75, metalness: 0.1 });   // r3：深灰绿、贴墙刷漆（原 0xbdbaa9 在暗场里是一条亮白折线）   // r2：和墙一起刷过漆的穿线管（不再是亮镀锌线）
    const pb = (w, h, d, mat, x, y, z, o = {}) => { const m = S.box(w, h, d, mat, x, y, z, { cast: !!o.cast, bevel: o.bevel ?? 0 }); m.userData.prop = true; return m; };
    const tube = (len, r, mat, x, y, z, ax) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat); m.position.set(x, y, z); if (ax === 'z') m.rotation.x = Math.PI / 2; m.castShadow = true; m.receiveShadow = true; m.userData.prop = true; scene.add(m); return m; };
    // 开关（东墙内面 x = 2.9，门锁那一侧）
    pb(0.006, 0.115, 0.07, M.plate, 2.897, 1.25, 1.65, { bevel: 0.0025 });
    pb(0.012, 0.022, 0.01, M.plate, 2.889, 1.258, 1.65, { bevel: 0.002 }).rotation.z = -0.25;
    // 插座：西墙 / 南墙墙裙上（墙裙面比墙面凸 1 cm）
    const outlet = (x, z, alongZ) => {
      const W = alongZ ? [0.006, 0.115, 0.07] : [0.07, 0.115, 0.006];
      pb(...W, M.plate, x, 0.38, z, { bevel: 0.0025 });
      for (const dy of [-0.024, 0.024]) {
        const F = alongZ ? [0.005, 0.034, 0.038] : [0.038, 0.034, 0.005], o = alongZ ? [Math.sign(-x) * 0.003, 0] : [0, -Math.sign(z) * 0.003];
        pb(...F, M.plastic, x + o[0], 0.38 + dy, z + o[1], { bevel: 0.002 });
        for (const s of [-0.007, 0.007]) { const L = alongZ ? [0.004, 0.012, 0.003] : [0.003, 0.012, 0.004]; pb(...L, M.black, x + o[0] * 1.9 + (alongZ ? 0 : s), 0.383 + dy, z + o[1] * 1.9 + (alongZ ? s : 0)); }
      }
    };
    outlet(-2.887, -1.6, true); outlet(1.3, 2.387, false);
    // 穿线管：西墙内面 x = -2.9，y = 2.78 横走；z = 0.3 处一段立管下到接线盒
    // r2：管径 22 → 14 mm、贴墙（外皮离墙 1.5 mm）、横段 4.7 m → 1.5 m（z −1.2…0.3），左端拐上吊顶；只留管卡 2 个
    tube(1.5, 0.0045, M.conduit, -2.8945, 2.78, -0.45, 'z');
    for (const z of [-1.0, -0.3]) pb(0.011, 0.016, 0.012, M.conduit, -2.8945, 2.78, z);
    tube(1.2, 0.0045, M.conduit, -2.8945, 2.17, 0.3);
    tube(0.22, 0.0045, M.conduit, -2.8945, 2.89, -1.2);
    for (const z of [0.3, -1.2]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), M.conduit); e.position.set(-2.8945, 2.78, z); e.userData.prop = true; scene.add(e); }
    pb(0.05, 0.11, 0.11, M.metalLight, -2.875, 1.52, 0.3, { cast: true, bevel: 0.004 });
    for (const [dy, dz] of [[-0.04, -0.04], [0.04, 0.04]]) pb(0.004, 0.008, 0.008, M.steel, -2.849, 1.52 + dy, 0.3 + dz);
  }
  const cam = new THREE.Group(); cam.position.set(2.75, 2.8, 2.25); scene.add(cam);
  S.box(0.12, 0.12, 0.28, M.plastic, 0, 0, 0, { parent: cam }).rotation.set(-0.5, 0.75, 0);
  const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff2010, toneMapped: false }));
  camLed.position.set(-0.08, -0.05, -0.1); cam.add(camLed);
  S.box(0.3, 0.3, 0.06, M.metalLight, -1.6, 2.7, 2.42, { cast: false });                       // 喇叭
  S.troffer(-0.8, 0.2, H - 0.02, 0, { zone: 'test' });
  S.troffer(0.9, 0.2, H - 0.02, 0, { zone: 'test', power: 0.9 });

  // ---- 控制室（玻璃后，暗）：长控制台、CRT、开盘录音机、示波器、技师座位
  const consoleG = new THREE.Group(); consoleG.position.set(0, 0, -3.25); scene.add(consoleG);
  S.box(5, 0.82, 0.7, M.woodVeneer, 0, 0.41, 0, { parent: consoleG, bevel: 0.02 });
  S.box(5, 0.04, 0.75, M.darkSteel, 0, 0.84, 0, { parent: consoleG, bevel: 0.012 });
  contactBlob(consoleG, 5.55, 1.3, 0, 0.003, 0, 0.7);
  S.solids.push([-2.5, -3.6, 2.5, -2.9]);
  const reelsWall = [];
  const crt = makeCRT('read');
  const screens = [eeg, crt];
  for (const [x, kind] of [[-1.6, 'eeg'], [-0.5, 'read'], [1.4, 'eeg']]) {
    const c = kind === 'eeg' && x < 0 ? makeCRT('eeg') : kind === 'read' ? crt : makeCRT('eeg');
    if (!screens.includes(c)) screens.push(c);
    const mon = crtMonitor(PM, new THREE.MeshBasicMaterial({ map: c.tex, toneMapped: false }));
    mon.position.set(x, 0.86, 0.05); mon.rotation.y = Math.PI; consoleG.add(mon);   // 屏幕朝着坐在北边的技师
  }
  // 控制台斜面上的一排面板（朝技师）+ 桌面杂物
  for (let i = 0; i < 4; i++) { const p = rackPanel(PM, 0.9, 0.16, i % 2 ? 'leds' : 'knobs', leds0); p.position.set(-1.9 + i * 1.25, 0.8, -0.36); p.rotation.set(-0.35, Math.PI, 0); consoleG.add(p); }
  deskClutter(consoleG, PM, 0.2, 0.86, -0.18).rotation.y = Math.PI;
  // 开盘录音机（桌面上那台）
  const reel = reelDeck(PM, { w: 0.5, h: 0.5 }); reel.position.set(0.55, 1.12, 0.1); reel.rotation.set(-0.2, Math.PI, 0); consoleG.add(reel);
  const reels = [...reel.userData.reels];
  // 示波器 + 一排旋钮
  S.box(0.36, 0.26, 0.3, M.darkSteel, 2.1, 0.99, -3.3);   // 烘焙面：同上
  contactBlob(scene, 0.54, 0.48, 2.1, 0.862, -3.3, 0.66);
  for (let i = 0; i < 14; i++) S.box(0.025, 0.02, 0.025, M.black, -2.2 + i * 0.12, 0.865, -3.0, { cast: false });
  // 技师的椅子 + 夹板
  S.box(0.45, 0.05, 0.45, M.black, 0.9, 0.46, -4.25);   // 烘焙面：同上
  contactBlob(scene, 0.76, 0.76, 0.9, 0.003, -4.25, 0.62);
  S.box(0.3, 0.005, 0.4, M.plastic, 1.2, 0.865, -3.05, { cast: false });
  S.troffer(0, -4.3, H - 0.02, 0, { zone: 'control', power: 0.65, mat: M.tubeDim, color: 0xd7e0f0 });   // 审计：玻璃后太暗，机柜成一排米色方盒
  // 控制室的门（北墙）：只是摆设
  S.box(1.0, 2.1, 0.08, M.door, 2.0, 1.05, -5.93, { cast: false });
  // 北墙一排机柜：开盘磁带机、旋钮面板、跳线盘、指示灯（隔着观察玻璃能看到）
  const leds = leds0;
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 0.75; if (Math.abs(x - 2.0) < 0.55) continue;
    const cab = new THREE.Group(); cab.position.set(x, 0, -5.6); cab.userData.cab = true; scene.add(cab);
    S.box(0.7, 2.0, 0.6, i % 2 ? PM.beige : PM.beigeDark, 0, 1.0, 0, { parent: cab, bevel: 0.03 });
    S.box(0.72, 0.06, 0.62, M.darkSteel, 0, 2.03, 0, { parent: cab, bevel: 0.02 });
    S.box(0.72, 0.08, 0.62, M.black, 0, 0.04, 0, { parent: cab, bevel: 0.02 });
    contactBlob(cab, 1.22, 1.05, 0, 0.003, 0.05, 0.76);
    S.solids.push([x - 0.35, -5.9, x + 0.35, -5.3]);
    const front = 0.302;
    if (i % 2 === 0) {
      const d = reelDeck(PM, { w: 0.62, h: 0.66 }); d.position.set(0, 1.3, front); cab.add(d); reelsWall.push(...d.userData.reels);
      { const _p = rackPanel(PM, 0.66, 0.18, 'leds', leds); _p.position.set(0, 1.82, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.22, 'knobs'); _p.position.set(0, 0.78, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.4, 'patch'); _p.position.set(0, 0.45, front); cab.add(_p); }
    } else {
      { const _p = rackPanel(PM, 0.66, 0.3, 'meters'); _p.position.set(0, 1.7, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.18, 'leds', leds); _p.position.set(0, 1.42, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.5, 'patch'); _p.position.set(0, 1.05, front); cab.add(_p); }
      { const _p = rackPanel(PM, 0.66, 0.24, 'knobs'); _p.position.set(0, 0.65, front); cab.add(_p); }
      // 跳线盘上垂下来的跳线
      for (let k = 0; k < 6; k++) { const a = V3(x - 0.28 + k * 0.1, 1.15 + (k % 3) * 0.12, -5.6 + front + 0.01), b = V3(x - 0.2 + ((k * 7) % 5) * 0.09, 0.95 - (k % 2) * 0.12, -5.6 + front + 0.01); cable(scene, PM, a, b, 0.18 + (k % 3) * 0.06, [PM.cable, PM.cableR, PM.cableG][k % 3], 0.004); }
    }
  }
  // 地上沿墙脚走的粗线缆（控制台 → 机柜）
  for (let k = 0; k < 3; k++) cable(scene, PM, V3(-2.6 + k * 0.08, 0.6, -3.6), V3(-2.2 + k * 0.1, 0.5, -5.3), 0.55, PM.cable, 0.012);

  // ---- 转运走廊 x[3,14.2] z[-0.4,2.0]
  S.wall(3, -0.4, 11.8, -0.4);
  S.wallWithHole(3, 2.0, 11.8, 2.0, 5.6, 6.8, 2.6, H);                      // 布柜凹位 x∈[8.6, 9.8]
  // 布柜凹位（深 0.95 m）：三面墙；层板只在最里面 0.3 m（人能整个站进去，背贴着叠好的床单，不会插进层板里）
  S.wall(8.6, 2.0, 8.6, 2.95, H, { noWainscot: true }); S.wall(9.8, 2.0, 9.8, 2.95, H, { noWainscot: true }); S.wall(8.6, 2.95, 9.8, 2.95, H, { noWainscot: true });
  for (const y of [0.45, 1.0, 1.55, 2.1]) {
    S.box(1.1, 0.03, 0.3, M.metalLight, 9.2, y, 2.77, { cast: false });
    for (let k = 0; k < 3; k++) S.box(0.32, 0.1 + rnd() * 0.06, 0.26, M.linen, 8.86 + k * 0.34, y + 0.07, 2.77, { cast: false });
  }
  for (const x of [8.68, 9.72]) S.box(0.03, 2.2, 0.3, M.metalLight, x, 1.1, 2.77, { cast: false });   // 层板立柱
  S.solids.push([8.65, 2.55, 9.75, 2.95]);   // 审计修复：层板无碰撞，人退到 z=2.63 躯干插进层板/布草（full-065）
  // 走廊东端 —— 丁字口：北支 x[11.8,14.2] z[-7,-0.4]，南支（洗衣侧廊）z[2.0,11]
  S.wall(14.2, -7, 14.2, 11);                                                // 东墙（贯穿）
  S.wall(11.8, -7, 11.8, -0.4);                                              // 北支西墙
  S.wall(11.8, -7, 14.2, -7);                                                // 北支尽头
  S.wall(11.8, 2.0, 11.8, 11);                                               // 南支西墙
  // 北支尽头：观察房的门（关着、从外面锁）+ 挡条
  S.box(1.1, 2.1, 0.1, M.door, 13.0, 1.05, -6.9);
  const obsSign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'OBSERVATION · 011' }], { w: 512, h: 128, font: 'bold 46px Arial' }), roughness: 0.6 }));
  obsSign.position.set(13.0, 2.35, -6.84); scene.add(obsSign);
  const bar = S.box(2.3, 0.12, 0.1, M.steel, 13.0, 0.35, -6.1, { solid: true });
  for (const x of [11.95, 14.05]) S.box(0.08, 0.5, 0.1, M.steel, x, 0.25, -6.1);
  // 布车（空的帆布洗衣车）
  const cart = new THREE.Group(); cart.position.set(13.0, 0, -1.6); scene.add(cart);
  S.box(0.7, 0.04, 1.0, M.steel, 0, 0.22, 0, { parent: cart });
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.7, 0.96, 1, 1, 1), M.canvasCart);
  bag.position.y = 0.6; cart.add(bag);
  // 审计：布车原来是白色小方盒——加四角钢柱+顶部框管+探出框口的布团，有洗衣车身份
  for (const [x, z] of [[-0.34, -0.49], [0.34, -0.49], [-0.34, 0.49], [0.34, 0.49]]) S.box(0.025, 0.78, 0.025, M.steel, x, 0.6, z, { parent: cart });
  for (const z of [-0.49, 0.49]) S.box(0.71, 0.025, 0.025, M.steel, 0, 0.98, z, { parent: cart });
  for (const x of [-0.34, 0.34]) S.box(0.025, 0.025, 1.0, M.steel, x, 0.98, 0, { parent: cart });
  for (const [x, z, s] of [[-0.15, -0.25, 0.3], [0.16, 0.05, 0.34], [-0.08, 0.3, 0.27]]) {
    const lump = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), M.linen);
    lump.scale.set(s, s * 0.42, s * 1.15); lump.position.set(x, 0.96, z); lump.castShadow = true; cart.add(lump);
  }
  for (const [x, z] of [[-0.3, -0.42], [0.3, -0.42], [-0.3, 0.42], [0.3, 0.42]]) {
    S.box(0.03, 0.2, 0.03, M.steel, x, 0.12, z, { parent: cart });
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12), M.rubber);
    wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.045, z); cart.add(wh);
  }
  // 洗衣标牌（带灯）：南支入口上方
  const laundry = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.26, 0.08), [
    M.metalLight, M.metalLight, M.metalLight, M.metalLight,
    new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'LAUNDRY  ▼  SERVICE' }], { w: 512, h: 128, bg: '#1d2a22', fg: '#f3f0d0', border: '#c8c29a', font: 'bold 50px Arial', glow: true }), emissive: 0xffffff, emissiveIntensity: 0.9, emissiveMap: null, roughness: 0.5 }),
    M.metalLight]);
  laundry.material[4].emissiveMap = laundry.material[4].map;
  laundry.position.set(13.0, 2.55, 2.3); scene.add(laundry);
  // 走廊里的设备：消防栓箱、长椅、配电箱、管道
  S.box(0.5, 0.8, 0.18, new THREE.MeshStandardMaterial({ color: 0x9a1d18, roughness: 0.5 }), 6.0, 1.3, -0.3, { cast: false });
  S.box(1.6, 0.45, 0.4, M.woodVeneer, 10.5, 0.225, -0.18, { solid: true });
  S.box(0.6, 0.9, 0.2, M.metalLight, 4.6, 1.5, 1.9, { cast: false });
  for (const z of [-0.2, 0.0]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 11, 10), M.steel); p.rotation.z = Math.PI / 2; p.position.set(8.6, 2.78, z); scene.add(p); }
  const corSign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.28), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'LEVEL 1  ·  AUTHORIZED PERSONNEL ONLY' }], { w: 1024, h: 200, bg: '#f2efe4', fg: '#7a1411', font: 'bold 64px Arial' }), roughness: 0.6 }));
  corSign.position.set(7.4, 2.15, -0.29); scene.add(corSign);
  // 楼梯间的门（布伦纳从这里下楼去看警报）
  S.box(1.0, 2.1, 0.08, M.door, 7.0, 1.05, -0.31, { cast: false });
  const stairSign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.24), new THREE.MeshStandardMaterial({ map: plaqueTexture([{ text: 'STAIRWELL B', font: 'bold 50px Arial' }, { text: 'LEVELS B1 - B3', font: '34px Arial' }], { w: 512, h: 140 }), roughness: 0.6 }));
  stairSign.position.set(7.0, 2.32, -0.28); scene.add(stairSign);  S.troffer(4.6, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor' });
  S.troffer(7.8, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor', flicker: true });
  S.troffer(11.0, 0.8, H - 0.02, Math.PI / 2, { zone: 'corridor', power: 0.85 });
  S.troffer(13.0, -3.5, H - 0.02, 0, { zone: 'north', power: 0.7 });
  // 南支：洗衣侧廊，墙上挂着待收的布袋、洗衣机房门；尽头是维修门
  S.troffer(13.0, 5.0, H - 0.02, 0, { zone: 'south', power: 0.8, color: 0xf2ead6 });
  for (let i = 0; i < 3; i++) S.box(0.5, 0.7, 0.4, M.canvasCart, 12.1, 0.35, 4.0 + i * 0.6, { solid: true });
  S.box(0.08, 2.1, 1.0, M.door, 14.15, 1.05, 7.0, { cast: false });
  // ---- 维修门（南支尽头 z = 11，x∈[12.4,13.6]），铰链在 x = 12.4，向外（+z）开
  S.wall(11.8, 11, 12.4, 11, H, { noWainscot: false }); S.wall(13.6, 11, 14.2, 11);
  S.wall(12.4, 11, 13.6, 11, H - 2.2, { y0: 2.2, solid: false, noWainscot: true });
  const mDoorPivot = new THREE.Group(); mDoorPivot.position.set(12.4, 0, 11.25); scene.add(mDoorPivot);
  const mDoor = S.box(1.2, 2.18, 0.07, M.doorDark, 0.6, 1.09, 0, { parent: mDoorPivot });   // 二轮：门面贴图（凹板/锈痕/踢脚）
  S.box(0.3, 0.06, 0.04, M.steel, 1.0, 1.0, -0.06, { parent: mDoorPivot });          // 推杆
  // 门上方的闭门器
  const closer = S.box(0.34, 0.07, 0.07, M.darkSteel, 0.35, 2.05, -0.07, { parent: mDoorPivot });
  // 支杆：挂在门内侧下沿，离铰链 0.95 m；能向下插进地上的停靠槽
  const strutPivot = new THREE.Group(); strutPivot.position.set(0.95, 0.42, -0.06); mDoorPivot.add(strutPivot);
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.42, 12), M.safetyYellow);   // 二轮：支杆加粗 + 安全黄，远处读得出来
  strut.position.y = -0.21; strut.castShadow = true; strutPivot.add(strut);
  const strutTip = new THREE.Mesh(new THREE.SphereGeometry(0.037, 10, 8), new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 }));
  strutTip.position.y = -0.42; strutPivot.add(strutTip);
  strutPivot.rotation.x = 1.15;                                              // 平时收起（翘着）
  // 地面停靠槽：门开到 55° 时支杆正好落进去
  const SLOT_ANGLE = 0.96;
  const slotPos = new THREE.Vector3(12.4 + Math.cos(SLOT_ANGLE) * 0.95 + Math.sin(SLOT_ANGLE) * 0.06, 0.002, 11.25 + Math.sin(SLOT_ANGLE) * 0.95 - Math.cos(SLOT_ANGLE) * 0.06);
  const slot = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.05), new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.9 }));
  slot.rotation.x = -Math.PI / 2; slot.rotation.z = -SLOT_ANGLE; slot.position.copy(slotPos); scene.add(slot);
  const slotRim = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 4), M.steel);
  slotRim.rotation.x = -Math.PI / 2; slotRim.position.copy(slotPos).setY(0.003); scene.add(slotRim);
  const maintLamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffc77a, emissiveIntensity: 4 }));
  maintLamp.position.set(13.0, 2.5, 10.6); scene.add(maintLamp);
  S.fixtures.push({ pos: new THREE.Vector3(13.0, 2.35, 10.4), color: 0xffdcb0, power: 0.6, lens: null, zone: 'maint' });
  // 维修门上方的“SERVICE EXIT”
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.16), new THREE.MeshBasicMaterial({ map: signTexture([{ text: 'SERVICE EXIT' }], { w: 512, h: 128, bg: '#3a0a08', fg: '#ff5a3a', border: null, font: 'bold 62px Arial', glow: true }), toneMapped: false }));
  exitSign.position.set(13.0, 2.62, 10.88); scene.add(exitSign);

  // =====================================================================
  //  二轮大改：室内布景层（全部 prop 不进烘焙图集；贴墙/贴桌面/贴门面，不加碰撞、不改路线）
  // =====================================================================
  {
    const wireGlassMat = new THREE.MeshStandardMaterial({ roughness: 0.18, metalness: 0.2, envMapIntensity: 1.4, map: ctex(128, 160, (g, w, h) => {
      g.fillStyle = '#16211e'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(190,220,210,.34)'); gr.addColorStop(0.45, 'rgba(190,220,210,.05)'); gr.addColorStop(1, 'rgba(120,160,150,.18)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(150,158,150,.75)'; g.lineWidth = 1.6;
      for (let x = -h; x < w + h; x += 13) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
    }) });
    const stainMat = decalMat(ctex(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) { const x = DR() * w, L = h * (0.4 + DR() * 0.6), gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, `rgba(84,70,42,${0.34 + DR() * 0.3})`); gr.addColorStop(1, 'rgba(84,70,42,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + DR() * 9, L); }
      for (let i = 0; i < 22; i++) { const x = DR() * w, y = DR() * h, r = 8 + DR() * 34, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(66,64,44,${0.16 + DR() * 0.22})`); gr.addColorStop(1, 'rgba(66,64,44,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    }));
    const moldMat = decalMat(ctex(160, 160, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) { const x = w / 2 + (DR() - 0.5) * w * 0.92, y = h - Math.pow(DR(), 1.6) * h * 0.92; g.fillStyle = `rgba(${34 + DR() * 26 | 0},${52 + DR() * 30 | 0},${34 + DR() * 20 | 0},${0.3 + DR() * 0.5})`; g.beginPath(); g.arc(x, y, 1.5 + DR() * 7, 0, TAU); g.fill(); }
    }));
    const hazardMat = decalMat(ctex(256, 64, (g, w, h) => {   // 修丑轮：暗芥末黄 + 黑条加宽 + 重磨损 + 整体透明度 0.62，不再像斑马线
      g.fillStyle = '#7d6830'; g.fillRect(0, 0, w, h); g.fillStyle = '#17181a';
      for (let x = -h; x < w + h; x += 52) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 30, h); g.lineTo(x + 30 + h, 0); g.lineTo(x + h, 0); g.fill(); }
      for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(52,48,38,${DR() * 0.75})`; g.fillRect(DR() * w, DR() * h, 3, 2); }
      const hr = lrng(7717);   // 修丑轮：加重磨损走私有随机，不动共享 DR 序列（散布位置不变）
      for (let i = 0; i < 480; i++) { g.fillStyle = `rgba(52,48,38,${hr() * 0.75})`; g.fillRect(hr() * w, hr() * h, 3, 2); }
      for (let i = 0; i < 260; i++) g.clearRect(hr() * w, hr() * h, 3 + hr() * 6, 2 + hr() * 3);
    }), 0.62);
    const mugMat = new THREE.MeshStandardMaterial({ roughness: 0.52, map: ctex(128, 128, (g, w, h) => {   // 修丑轮：暗红 + 米白条纹马克杯（原共用 redPaint 太艳）
      g.fillStyle = '#64261f'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#cfc4a8'; g.fillRect(0, 34, w, 9); g.fillRect(0, 52, w, 4); g.fillRect(0, 92, w, 7);
      const mr = lrng(8813); for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(30,18,14,${mr() * 0.35})`; g.fillRect(mr() * w, mr() * h, 2, 2); }
    }) });
    const kickMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.65, map: ctex(256, 96, (g, w, h) => {
      g.fillStyle = '#7e8580'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(${DR() < 0.5 ? '235,240,236' : '36,40,38'},${0.05 + DR() * 0.09})`; g.fillRect(0, y, w, 1.2); }
      g.lineCap = 'round';
      for (let i = 0; i < 52; i++) { const x = DR() * w, y = h - DR() * h * 0.8; g.strokeStyle = `rgba(16,16,14,${0.3 + DR() * 0.45})`; g.lineWidth = 1.4 + DR() * 3.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10 + DR() * 46, y + (DR() - 0.5) * 9); g.stroke(); }
      g.fillStyle = 'rgba(20,22,20,.55)'; g.fillRect(0, h - 9, w, 9);
    }) });
    const paperMat = new THREE.MeshStandardMaterial({ roughness: 0.92, map: ctex(128, 160, (g, w, h) => {
      g.fillStyle = '#e3ddc9'; g.fillRect(0, 0, w, h); g.fillStyle = '#454a44'; g.font = 'bold 11px Arial'; g.fillText('SESSION LOG', 10, 18);
      g.strokeStyle = 'rgba(96,104,96,.65)'; for (let y = 32; y < h - 8; y += 12) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y); g.stroke(); }
      g.fillStyle = 'rgba(44,48,54,.85)'; g.font = '10px "Courier New",monospace';
      for (let r = 0; r < 9; r++) g.fillText((120 + r * 23) + '  ' + (r % 3 ? 'OK' : 'SPIKE'), 14, 43 + r * 12);
    }) });
    const tagMat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, map: signTex([['LINEN', 'bold 54px Arial'], ['EXCHANGE', 'bold 40px Arial']], { w: 256, h: 160, bg: '#e6dfc8', fg: '#33404c' }) });

    // ---- 墙面 AO 贴花（烘焙 AO 之外再压一层，墙脚/墙角/天花边一眼有体积）----
    const aoMat = decalMat(ctex(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(6,9,7,.66)'); gr.addColorStop(0.5, 'rgba(6,9,7,.30)'); gr.addColorStop(1, 'rgba(6,9,7,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
    const aoTopMat = decalMat(ctex(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(6,9,7,.58)'); gr.addColorStop(0.55, 'rgba(6,9,7,.24)'); gr.addColorStop(1, 'rgba(6,9,7,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }));
    const cornerMat = decalMat(ctex(160, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(5,8,6,0)'); gr.addColorStop(0.5, 'rgba(5,8,6,.60)'); gr.addColorStop(1, 'rgba(5,8,6,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const gv = g.createLinearGradient(0, h, 0, 0); gv.addColorStop(0, 'rgba(5,8,6,.34)'); gv.addColorStop(0.4, 'rgba(5,8,6,0)'); g.fillStyle = gv; g.fillRect(0, 0, w, h);
    }));
    const baseAO = (len, x, z, ry) => plane(len, 0.66, aoMat, x, 0.33, z, { ry, ro: 1 });
    const topAO = (len, x, z, ry) => plane(len, 0.58, aoTopMat, x, 2.71, z, { ry, ro: 1 });
    baseAO(8.6, 7.4, -0.272, 0); baseAO(5.5, 5.85, 1.872, Math.PI); baseAO(1.8, 10.85, 1.872, Math.PI);          // 走廊南北墙
    baseAO(5.8, 0, 2.372, Math.PI); baseAO(4.8, -2.872, 0, Math.PI / 2); baseAO(2.9, 2.872, -1.05, -Math.PI / 2); baseAO(1.1, 2.872, 1.95, -Math.PI / 2); baseAO(5.8, 0, -2.372, 0);   // 试验室
    baseAO(8.6, 11.928, 6.5, Math.PI / 2); baseAO(8.6, 14.072, 6.5, -Math.PI / 2); baseAO(0.55, 12.08, 10.872, Math.PI); baseAO(0.55, 13.92, 10.872, Math.PI);   // 洗衣侧廊
    baseAO(6.4, 11.928, -3.7, Math.PI / 2); baseAO(6.4, 14.072, -3.7, -Math.PI / 2); baseAO(2.3, 13, -6.832, 0);   // 北支
    baseAO(1.1, 9.2, 2.842, Math.PI); baseAO(0.92, 8.718, 2.48, Math.PI / 2); baseAO(0.92, 9.682, 2.48, -Math.PI / 2);   // 布柜凹位
    topAO(8.6, 7.4, -0.285, 0); topAO(8.6, 7.4, 1.885, Math.PI); topAO(5.8, 0, 2.385, Math.PI); topAO(4.8, -2.885, 0, Math.PI / 2); topAO(4.8, 2.885, 0, -Math.PI / 2);
    for (const [x, z, ry] of [[-2.8, -2.3, Math.PI / 4], [2.8, -2.3, -Math.PI / 4], [-2.8, 2.3, Math.PI * 0.75], [2.8, 2.3, -Math.PI * 0.75],
      [12.0, 10.8, Math.PI * 0.75], [14.0, 10.8, -Math.PI * 0.75], [12.0, -6.8, Math.PI / 4], [14.0, -6.8, -Math.PI / 4],
      [8.8, 2.75, Math.PI * 0.75], [9.6, 2.75, -Math.PI * 0.75], [3.2, -0.2, Math.PI / 4], [11.6, 1.8, -Math.PI * 0.75]])
      plane(0.9, 3, cornerMat, x, 1.5, z, { ry, ro: 1 });

    // ---- 门框/踢脚/观察窗/推杆（各门统一加厚）----
    const frameNS = (cx, cz, w, h) => { pb(0.09, h, 0.08, M.darkSteel, cx - w / 2, h / 2, cz); pb(0.09, h, 0.08, M.darkSteel, cx + w / 2, h / 2, cz); pb(w + 0.18, 0.1, 0.08, M.darkSteel, cx, h + 0.03, cz); };
    const frameEW = (cx, cz, w, h) => { pb(0.08, h, 0.09, M.darkSteel, cx, h / 2, cz - w / 2); pb(0.08, h, 0.09, M.darkSteel, cx, h / 2, cz + w / 2); pb(0.08, 0.1, w + 0.18, M.darkSteel, cx, h + 0.03, cz); };
    const doorFaceNS = (cx, cz, dir) => {   // dir=+1 门面朝 +z
      plane(0.94, 0.32, kickMat, cx, 0.18, cz, { ry: dir > 0 ? 0 : Math.PI });
      pb(0.3, 0.44, 0.03, M.darkSteel, cx + 0.26, 1.56, cz - dir * 0.008);
      plane(0.22, 0.36, wireGlassMat, cx + 0.26, 1.56, cz + dir * 0.01, { ry: dir > 0 ? 0 : Math.PI });
      cyl(0.02, 0.02, 0.8, M.railSteel || M.steel, cx, 1.02, cz + dir * 0.085, { rz: Math.PI / 2 });
      for (const dx of [-0.36, 0.36]) pb(0.05, 0.09, 0.09, M.darkSteel, cx + dx, 1.02, cz + dir * 0.04);
      for (const y of [0.45, 1.1, 1.78]) cyl(0.026, 0.026, 0.17, M.darkSteel, cx - 0.52, y, cz + dir * 0.02);
    };
    frameNS(7.0, -0.262, 1.08, 2.16); doorFaceNS(7.0, -0.262, 1);                    // 楼梯门
    frameNS(13.0, -6.828, 1.18, 2.16); doorFaceNS(13.0, -6.828, 1);                  // 观察房门
    plane(1.06, 0.09, M.redPaint, 13.0, 1.92, -6.822);                               // 观察房门红带
    frameNS(2.0, -5.868, 1.08, 2.16); doorFaceNS(2.0, -5.868, 1);                    // 控制室门
    frameNS(13.0, 10.862, 1.3, 2.26);                                                // 维修门框（内侧）
    frameEW(14.068, 7.0, 1.08, 2.16);                                                // 洗衣房门
    plane(0.94, 0.32, kickMat, 14.058, 0.18, 7.0, { ry: -Math.PI / 2 });
    cyl(0.02, 0.02, 0.8, M.railSteel || M.steel, 13.985, 1.02, 7.0, { rx: Math.PI / 2 });
    frameEW(3.128, 0.9, 1.08, 2.16); frameEW(2.872, 0.9, 1.08, 2.16);                // 试验室门两侧门框
    signPlate([['3', 'bold 92px Arial']], 0.24, 0.24, 3.145, 1.78, 1.62, { ry: Math.PI / 2, w: 160, h: 160 });

    // ---- 00D 走廊：防撞扶手 / 标牌 / 海报栏 / 管道阀门 / 线槽 ----
    const bumper = (x0, x1, z) => {
      pb(x1 - x0, 0.14, 0.055, M.woodVeneer, (x0 + x1) / 2, 0.82, z, { bevel: 0.012 });
      pb(x1 - x0, 0.03, 0.065, M.darkSteel, (x0 + x1) / 2, 0.735, z);
      for (let x = x0 + 0.35; x < x1; x += 1.55) pb(0.05, 0.1, 0.06, M.darkSteel, x, 0.82, z + (z < 0.8 ? -0.045 : 0.045));
    };
    bumper(3.25, 5.68, -0.255); bumper(7.58, 11.68, -0.255);                          // 北墙（避消防箱/楼梯门）
    bumper(3.25, 4.24, 1.855); bumper(4.96, 8.52, 1.855); bumper(9.88, 11.68, 1.855);  // 南墙（避配电箱/布柜口）
    // 消防箱门面：玻璃 + 水带盘 + 字
    plane(0.46, 0.76, new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.25, map: ctex(192, 320, (g, w, h) => {
      g.fillStyle = '#7e1a14'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1c2422'; g.fillRect(22, 54, w - 44, h - 130);
      g.strokeStyle = '#c9c2ae'; g.lineWidth = 13; g.beginPath(); g.arc(w / 2, h / 2 - 18, 52, 0, TAU); g.stroke();
      g.strokeStyle = '#8f8874'; g.lineWidth = 9; g.beginPath(); g.arc(w / 2, h / 2 - 18, 34, 0, TAU); g.stroke();
      g.fillStyle = '#e8e2cf'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.fillText('FIRE HOSE', w / 2, 36);
      g.font = 'bold 19px Arial'; g.fillText('IN CASE OF FIRE', w / 2, h - 48); g.fillText('BREAK GLASS', w / 2, h - 22);
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(220,238,230,.30)'); gr.addColorStop(0.5, 'rgba(220,238,230,.04)'); g.fillStyle = gr; g.fillRect(22, 54, w - 44, h - 130);
    }) }), 6.0, 1.3, -0.205);
    signPlate([['FIRE', 'bold 62px Arial']], 0.52, 0.2, 6.0, 1.86, -0.285, { bg: '#8e1f18', fg: '#f2ead2', w: 320, h: 128 });
    // 疏散图海报（北墙）
    plane(1.0, 1.26, M.darkSteel, 8.85, 1.7, -0.288, { ro: 1 });
    plane(0.94, 1.2, new THREE.MeshStandardMaterial({ roughness: 0.85, map: ctex(384, 488, (g, w, h) => {
      g.fillStyle = '#e7e1cb'; g.fillRect(0, 0, w, h); g.fillStyle = '#26313c'; g.font = 'bold 30px Arial'; g.textAlign = 'center';
      g.fillText('EVACUATION PLAN', w / 2, 42); g.font = 'bold 20px Arial'; g.fillText('LEVEL 1 · WEST WING', w / 2, 72);
      g.strokeStyle = '#3c4650'; g.lineWidth = 5; g.strokeRect(36, 110, w - 72, 250);
      g.lineWidth = 3; for (const x of [110, 190, 270]) { g.beginPath(); g.moveTo(x, 110); g.lineTo(x, 360); g.stroke(); }
      g.beginPath(); g.moveTo(36, 235); g.lineTo(w - 36, 235); g.stroke();
      g.strokeStyle = '#b02a1e'; g.lineWidth = 7; g.setLineDash([16, 10]); g.beginPath(); g.moveTo(150, 300); g.lineTo(150, 235); g.lineTo(320, 235); g.lineTo(320, 392); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#b02a1e'; g.beginPath(); g.arc(150, 300, 13, 0, TAU); g.fill();
      g.font = 'bold 19px Arial'; g.fillText('YOU ARE HERE', 150, 338); g.fillText('EXIT →', 300, 424);
      g.fillStyle = '#26313c'; g.font = '17px Arial'; g.fillText('DO NOT USE ELEVATORS', w / 2, 458);
    }) }), 8.85, 1.7, -0.274);
    // 公告栏（南墙，软木 + 纸片）
    plane(1.42, 0.98, M.darkSteel, 6.4, 1.72, 1.888, { ry: Math.PI, ro: 1 });
    plane(1.34, 0.9, new THREE.MeshStandardMaterial({ roughness: 0.95, map: ctex(512, 344, (g, w, h) => {
      g.fillStyle = '#9a7a52'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${90 + DR() * 80 | 0},${64 + DR() * 52 | 0},${36 + DR() * 30 | 0},.5)`; g.fillRect(DR() * w, DR() * h, 3, 2); }
      const notes = [['SHIFT ROTA', '#e8e2cf'], ['NO SMOKING', '#e5c9c2'], ['LAUNDRY', '#dfe6da'], ['011 — OBS', '#e8e2cf'], ['KEYS → DESK', '#e9dfba'], ['REPORT LEAKS', '#dfe6da']];
      notes.forEach(([t, bg], i) => { const x = 26 + (i % 3) * 164, y = 24 + ((i / 3) | 0) * 162; g.save(); g.translate(x + 70, y + 66); g.rotate((DR() - 0.5) * 0.09);
        g.fillStyle = 'rgba(30,24,16,.4)'; g.fillRect(-66, -58, 140, 132); g.fillStyle = bg; g.fillRect(-70, -64, 140, 132);
        g.fillStyle = '#333a40'; g.font = 'bold 17px Arial'; g.textAlign = 'center'; g.fillText(t, 0, -38);
        g.strokeStyle = 'rgba(80,88,84,.7)'; for (let r = 0; r < 5; r++) { g.beginPath(); g.moveTo(-56, -16 + r * 17); g.lineTo(56 - DR() * 30, -16 + r * 17); g.stroke(); }
        g.fillStyle = '#b02a1e'; g.beginPath(); g.arc(0, -56, 6, 0, TAU); g.fill(); g.restore(); });
    }) }), 6.4, 1.72, 1.874, { ry: Math.PI });
    signPlate([['LINEN', 'bold 66px Arial']], 0.72, 0.24, 9.2, 2.79, 1.888, { ry: Math.PI, w: 384, h: 128 });
    signPlate([['OBSERVATION', 'bold 44px Arial'], ['←  NORTH', 'bold 40px Arial']], 0.86, 0.34, 11.72, 2.1, -0.285, { w: 512, h: 200 });
    // 吊牌（走廊东端，双面）
    pb(0.05, 0.36, 1.66, M.darkSteel, 11.15, 2.42, 0.8);
    const hangTex = signTex([['OBSERVATION  ←', 'bold 58px Arial'], ['LAUNDRY  →', 'bold 58px Arial']], { w: 768, h: 176, bg: '#22303a', fg: '#e9e4cc' });
    plane(1.6, 0.33, new THREE.MeshStandardMaterial({ map: hangTex, roughness: 0.55 }), 11.12, 2.42, 0.8, { ry: -Math.PI / 2 });
    plane(1.6, 0.33, new THREE.MeshStandardMaterial({ map: hangTex, roughness: 0.55 }), 11.18, 2.42, 0.8, { ry: Math.PI / 2 });
    for (const z of [0.22, 1.38]) cyl(0.012, 0.012, 0.42, M.darkSteel, 11.15, 2.8, z);
    // 顶管法兰/吊架 + 立管阀门轮 + 压力表
    for (const z of [-0.2, 0]) for (const x of [4.4, 6.4, 8.4, 10.4]) {
      cyl(0.08, 0.08, 0.045, M.rustSteel, x, 2.78, z, { rz: Math.PI / 2 });
      pb(0.035, 0.2, 0.035, M.darkSteel, x + 0.9, 2.9, z);
    }
    cyl(0.035, 0.035, 0.9, M.rustSteel, 5.2, 2.34, -0.16);
    ball(0.055, M.rustSteel, 5.2, 2.78, -0.16);
    ring(0.12, 0.018, M.redPaint, 5.2, 2.0, -0.055);
    pb(0.22, 0.026, 0.02, M.redPaint, 5.2, 2.0, -0.055); pb(0.026, 0.22, 0.02, M.redPaint, 5.2, 2.0, -0.055);
    cyl(0.02, 0.02, 0.12, M.brass, 5.2, 2.0, -0.11, { rx: Math.PI / 2 });
    cyl(0.062, 0.062, 0.04, M.darkSteel, 5.56, 2.34, -0.15, { rx: Math.PI / 2 });
    plane(0.105, 0.105, new THREE.MeshStandardMaterial({ roughness: 0.4, map: ctex(128, 128, (g, w, h) => {
      g.fillStyle = '#ece7d6'; g.beginPath(); g.arc(64, 64, 62, 0, TAU); g.fill(); g.strokeStyle = '#26282a'; g.lineWidth = 5; g.stroke();
      for (let i = 0; i <= 10; i++) { const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5; g.lineWidth = i % 5 ? 2.5 : 5; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 57, 64 + Math.sin(a) * 57); g.stroke(); }
      g.strokeStyle = '#b02a1e'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(2.4) * 44, 64 + Math.sin(2.4) * 44); g.stroke();
      g.fillStyle = '#26282a'; g.font = 'bold 17px Arial'; g.textAlign = 'center'; g.fillText('PSI', 64, 96);
    }) }), 5.56, 2.34, -0.126);
    // 南墙线槽 + 线缆 + 接线盒；配电箱门面
    pb(8.6, 0.04, 0.17, M.darkSteel, 7.3, 2.63, 1.8);
    cyl(0.015, 0.015, 8.6, M.black, 7.3, 2.675, 1.76, { rz: Math.PI / 2 });
    cyl(0.013, 0.013, 8.6, M.redPaint, 7.3, 2.675, 1.85, { rz: Math.PI / 2 });
    for (const x of [4.2, 7.3, 10.4]) { pb(0.24, 0.17, 0.1, M.metalLight, x, 2.46, 1.85); cyl(0.014, 0.014, 0.14, M.black, x, 2.58, 1.83); }
    plane(0.54, 0.84, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.4, map: ctex(192, 300, (g, w, h) => {
      g.fillStyle = '#8b918a'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(34,38,36,.8)'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20);
      g.fillStyle = '#2c3130'; for (let i = 0; i < 7; i++) g.fillRect(34, 44 + i * 17, w - 68, 7);
      g.fillStyle = '#c8a41e'; g.beginPath(); g.moveTo(w / 2, 196); g.lineTo(w / 2 - 34, 256); g.lineTo(w / 2 + 34, 256); g.fill();
      g.fillStyle = '#1c1e20'; g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.fillText('!', w / 2, 248);
      g.font = 'bold 19px Arial'; g.fillText('480 V', w / 2, 286);
    }) }), 4.6, 1.5, 1.795, { ry: Math.PI });
    // 长椅：木条座面/靠背条/钢腿/毯子（原实心盒不动，只加面层）
    for (let i = 0; i < 5; i++) pb(1.64, 0.032, 0.066, M.woodVeneer, 10.5, 0.466, -0.345 + i * 0.082, { bevel: 0.008 });
    for (const y of [0.13, 0.25, 0.37]) pb(1.64, 0.075, 0.02, M.woodVeneer, 10.5, y, 0.028);
    for (const x of [9.82, 11.18]) { pb(0.055, 0.45, 0.055, M.darkSteel, x, 0.225, -0.02); pb(0.055, 0.45, 0.055, M.darkSteel, x, 0.225, -0.34); pb(0.05, 0.04, 0.4, M.darkSteel, x, 0.05, -0.18); }
    pb(0.44, 0.09, 0.34, M.linen, 10.98, 0.528, -0.18, { bevel: 0.025, ry: 0.08 });
    pb(0.26, 0.016, 0.34, new THREE.MeshStandardMaterial({ color: 0x6e5638, roughness: 0.8 }), 10.02, 0.49, -0.18, { ry: -0.22 });
    // 布柜：垂布帘 + 卷巾 + 叠布堆（层板前沿以内，不挡人）
    for (const y of [0.45, 1.0, 1.55, 2.1]) {
      plane(1.06, 0.24, M.linen, 9.2, y - 0.1, 2.612, { ry: Math.PI });
      for (const x of [8.93, 9.47]) cyl(0.056, 0.056, 0.34, M.linen, x, y + 0.2, 2.77, { rz: Math.PI / 2 });
      pb(0.36, 0.1, 0.27, M.linen, 9.2, y + 0.19, 2.77, { bevel: 0.02 });
    }
    // 地面：磨损走道 / 擦痕 / 黄黑警戒 / 箭头
    const pathMat = decalMat(ctex(512, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(24,28,24,0)'); gr.addColorStop(0.28, 'rgba(24,28,24,.34)'); gr.addColorStop(0.72, 'rgba(24,28,24,.34)'); gr.addColorStop(1, 'rgba(24,28,24,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.lineCap = 'round';
      for (let i = 0; i < 90; i++) { const x = DR() * w, y = h * (0.2 + DR() * 0.6); g.strokeStyle = `rgba(14,16,12,${0.16 + DR() * 0.26})`; g.lineWidth = 1.4 + DR() * 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14 + DR() * 52, y + (DR() - 0.5) * 16); g.stroke(); }
    }));
    plane(8.9, 1.3, pathMat, 7.45, 0.004, 0.8, { rx: -Math.PI / 2, ro: 1 });
    plane(1.15, 0.17, hazardMat, 9.2, 0.005, 1.78, { rx: -Math.PI / 2 });   // 修丑轮：警戒带缩小
    plane(1.15, 0.18, hazardMat, 13.0, 0.005, 10.66, { rx: -Math.PI / 2 });   // 修丑轮：警戒带缩小
    const arrowMat = decalMat(ctex(160, 160, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(168,152,96,.34)';   // 修丑轮：箭头压暗做旧
      g.fillRect(18, 62, 84, 36); g.beginPath(); g.moveTo(96, 34); g.lineTo(148, 80); g.lineTo(96, 126); g.fill();
      for (let i = 0; i < 260; i++) { g.clearRect(DR() * w, DR() * h, 4, 4); } const ar = lrng(6619); for (let i = 0; i < 260; i++) g.clearRect(ar() * w, ar() * h, 4, 4);   // 修丑轮：额外磨损私有随机
    }));
    plane(0.34, 0.34, arrowMat, 10.55, 0.005, 0.8, { rx: -Math.PI / 2 });   // 修丑轮：箭头 0.58→0.34 m
    plane(0.34, 0.34, arrowMat, 13.0, 0.005, 8.9, { rx: -Math.PI / 2, rz: Math.PI / 2 });   // 修丑轮：箭头缩小   // 箭头朝南（维修门）
    // 墙面水痕（走廊两处 + 维修门一带加重）
    plane(0.8, 2.3, stainMat, 5.05, 1.55, -0.284); plane(0.7, 2.1, stainMat, 10.25, 1.6, -0.284);
    plane(0.8, 2.2, stainMat, 7.85, 1.55, 1.884, { ry: Math.PI });

    // ---- 00A/00B 试验室：观察玻璃窗框/窗台 / 桌面 / 椅子 / 墙面图表 ----
    for (const x of [-1.05, 1.05]) pb(0.045, 1.3, 0.17, M.darkSteel, x, 1.6, -2.5);
    pb(4.28, 0.07, 0.05, M.darkSteel, 0, 0.97, -2.415); pb(4.28, 0.07, 0.05, M.darkSteel, 0, 2.23, -2.415);
    for (const x of [-2.1, 0, 2.1]) pb(0.075, 1.32, 0.05, M.darkSteel, x, 1.6, -2.415);
    pb(4.34, 0.045, 0.16, M.metalLight, 0, 0.945, -2.42);
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x2e5a52, transparent: true, opacity: 0.42, roughness: 0.12, depthWrite: false });
    for (const x of [-2.06, 2.06]) plane(0.04, 1.26, tealMat, x, 1.6, -2.462);
    plane(4.14, 0.04, tealMat, 0, 0.995, -2.462); plane(4.14, 0.04, tealMat, 0, 2.205, -2.462);
    pb(0.26, 0.015, 0.34, new THREE.MeshStandardMaterial({ color: 0x6e5638, roughness: 0.8 }), -1.62, 0.976, -2.42, { ry: 0.2 });
    plane(0.22, 0.3, paperMat, -1.62, 0.986, -2.42, { rx: -Math.PI / 2, rz: -0.2 });
    cyl(0.036, 0.032, 0.095, mugMat, 1.72, 1.016, -2.42);   // 修丑轮：暗红条纹杯
    pb(0.3, 0.04, 0.22, paperMat, 1.24, 0.988, -2.42, { ry: -0.12 });
    // 墙面：PSI 图表 + 白板（南墙）
    plane(0.9, 1.14, M.darkSteel, -1.8, 1.74, 2.388, { ry: Math.PI, ro: 1 });
    plane(0.84, 1.08, new THREE.MeshStandardMaterial({ roughness: 0.85, map: ctex(336, 432, (g, w, h) => {
      g.fillStyle = '#e6e0ca'; g.fillRect(0, 0, w, h); g.fillStyle = '#26313c'; g.font = 'bold 25px Arial'; g.textAlign = 'center';
      g.fillText('PSI RESPONSE', w / 2, 40); g.font = 'bold 18px Arial'; g.fillText('SUBJECT 011 · 1983', w / 2, 68);
      g.strokeStyle = 'rgba(90,100,96,.5)'; g.lineWidth = 1.4;
      for (let x = 44; x < w - 30; x += 28) { g.beginPath(); g.moveTo(x, 96); g.lineTo(x, 356); g.stroke(); }
      for (let y = 96; y < 360; y += 28) { g.beginPath(); g.moveTo(44, y); g.lineTo(w - 34, y); g.stroke(); }
      g.strokeStyle = '#b02a1e'; g.lineWidth = 5; g.beginPath();
      for (let i = 0; i <= 40; i++) { const x = 44 + i * (w - 80) / 40, y = 330 - Math.pow(i / 40, 2.2) * 215 - Math.sin(i * 1.7) * 9; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g.fillStyle = '#26313c'; g.font = '16px Arial'; g.fillText('SESSION →', w / 2, 392);
    }) }), -1.8, 1.74, 2.374, { ry: Math.PI });
    plane(1.36, 0.94, M.darkSteel, 1.55, 1.72, 2.388, { ry: Math.PI, ro: 1 });
    plane(1.28, 0.86, new THREE.MeshStandardMaterial({ roughness: 0.35, map: ctex(512, 344, (g, w, h) => {
      g.fillStyle = '#dde2da'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(52,72,96,.85)'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(52, 250); g.bezierCurveTo(150, 90, 260, 300, 380, 130); g.stroke();
      g.strokeStyle = 'rgba(150,44,36,.85)'; g.beginPath(); g.arc(392, 118, 44, 0, TAU); g.stroke();
      g.fillStyle = '#33404c'; g.font = 'bold 30px Arial'; g.fillText('LOAD ↑', 56, 66); g.font = '24px Arial';
      g.fillText('do not touch slider', 56, 104); g.fillText('011 — 20:22', 330, 292);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(120,128,122,${DR() * 0.16})`; g.fillRect(DR() * w, DR() * h, 3, 2); }
    }) }), 1.55, 1.72, 2.374, { ry: Math.PI });
    pb(1.2, 0.03, 0.07, M.metalLight, 1.55, 1.23, 2.35);
    // 桌面（避开滑槽 z∈[-0.07,0.07] 与白线）：台灯/夹板/文件夹/铅笔/秒表/马克杯
    const lampGreen = new THREE.MeshStandardMaterial({ color: 0x27473a, roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide });
    cyl(0.075, 0.088, 0.026, M.darkSteel, -0.73, 0.773, -0.34, { parent: table });
    cyl(0.011, 0.011, 0.37, M.brass, -0.665, 0.945, -0.33, { parent: table, rz: 0.38 });
    ball(0.024, M.brass, -0.6, 1.105, -0.325, { parent: table });
    cyl(0.04, 0.092, 0.125, lampGreen, -0.545, 1.07, -0.31, { parent: table, rx: 0.22, rz: 0.68, open: true });
    ball(0.023, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffd9a0, emissiveIntensity: 2.6 }), -0.515, 1.03, -0.29, { parent: table });
    pb(0.25, 0.014, 0.34, new THREE.MeshStandardMaterial({ color: 0x6e5638, roughness: 0.8 }), 0.64, 0.768, -0.29, { parent: table, ry: -0.28 });
    plane(0.22, 0.31, paperMat, 0.64, 0.777, -0.29, { parent: table, rx: -Math.PI / 2, rz: 0.28 });
    pb(0.09, 0.02, 0.035, M.railSteel || M.steel, 0.565, 0.782, -0.415, { parent: table, ry: -0.28 });
    const folderCols = [0xb59a68, 0x8e3a30, 0x4c5e6e];
    folderCols.forEach((col, i) => pb(0.36, 0.016, 0.25, new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 }), 0.18 + (i - 1) * 0.012, 0.769 + i * 0.017, -0.345, { parent: table, ry: (i - 1) * 0.09 }));
    pb(0.17, 0.007, 0.009, M.safetyYellow, -0.3, 0.765, -0.27, { parent: table, ry: 0.45 });
    pb(0.17, 0.007, 0.009, M.redPaint, -0.28, 0.765, -0.215, { parent: table, ry: 0.18 });
    cyl(0.033, 0.033, 0.015, M.railSteel || M.steel, -0.12, 0.769, -0.31, { parent: table });
    plane(0.054, 0.054, decalMat(ctex(96, 96, (g) => {
      g.clearRect(0, 0, 96, 96); g.fillStyle = '#ece7d6'; g.beginPath(); g.arc(48, 48, 44, 0, TAU); g.fill();
      g.strokeStyle = '#26282a'; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; g.lineWidth = i % 3 ? 2 : 4; g.beginPath(); g.moveTo(48 + Math.cos(a) * 34, 48 + Math.sin(a) * 34); g.lineTo(48 + Math.cos(a) * 42, 48 + Math.sin(a) * 42); g.stroke(); }
      g.strokeStyle = '#b02a1e'; g.lineWidth = 4; g.beginPath(); g.moveTo(48, 48); g.lineTo(48 + Math.cos(-0.7) * 36, 48 + Math.sin(-0.7) * 36); g.stroke();
    })), -0.12, 0.778, -0.31, { parent: table, rx: -Math.PI / 2 });
    cyl(0.037, 0.033, 0.098, mugMat, 0.79, 0.81, 0.3, { parent: table });   // 修丑轮：暗红条纹杯
    ring(0.027, 0.0075, mugMat, 0.833, 0.812, 0.3, { parent: table, ry: Math.PI / 2 });
    // 椅子：靠背横肋 + 座面前唇
    for (const [y, z] of [[0.66, 0.216], [0.77, 0.227], [0.88, 0.238]]) pb(0.36, 0.03, 0.015, M.darkSteel, 0, y, z, { parent: chair, rx: 0.1 });   // 靠背背面横肋（镜头侧）
    cyl(0.017, 0.017, 0.42, M.chairSeat, 0, 0.462, -0.205, { parent: chair, rz: Math.PI / 2 });

    // ---- 00C 控制室：机柜散热孔/铭牌/线槽、控制台杂物、脑电车标签 ----
    scene.children.filter(c => c.userData.cab).forEach((cab, i) => {
      pb(0.74, 0.035, 0.64, M.darkSteel, 0, 2.09, 0, { parent: cab });
      for (let k = 0; k < 5; k++) pb(0.5, 0.017, 0.014, M.black, 0, 0.2 + k * 0.046, 0.31, { parent: cab });
      pb(0.022, 1.86, 0.022, M.redPaint, -0.355, 1.0, 0.29, { parent: cab });
      signPlate([[['EEG-1', 'REC-2', 'EEG-3', 'PATCH-4'][i] || 'RACK', 'bold 46px Arial']], 0.32, 0.1, 0, 1.95, 0.303, { parent: cab, w: 288, h: 88 });
    });
    pb(0.56, 0.03, 0.21, M.darkSteel, -0.5, 0.878, -0.3, { parent: consoleG });
    plane(0.52, 0.17, new THREE.MeshStandardMaterial({ roughness: 0.7, map: ctex(256, 84, (g, w, h) => {
      g.fillStyle = '#2c2f2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9c4b2';
      for (let r = 0; r < 4; r++) for (let i = 0; i < 14; i++) g.fillRect(8 + i * 17.4, 7 + r * 19, 14, 15);
    }) }), -0.5, 0.895, -0.3, { parent: consoleG, rx: -Math.PI / 2 });
    pb(0.3, 0.05, 0.22, paperMat, -2.22, 0.888, -0.08, { parent: consoleG, ry: 0.14 });
    pb(0.22, 0.075, 0.17, M.black, 2.26, 0.9, -0.2, { parent: consoleG, ry: 0.3 });
    pb(0.21, 0.038, 0.055, M.black, 2.26, 0.955, -0.2, { parent: consoleG, ry: 0.3 });
    cyl(0.037, 0.033, 0.098, new THREE.MeshStandardMaterial({ color: 0x33506e, roughness: 0.45 }), -2.0, 0.91, 0.26, { parent: consoleG });
    signPlate([['EEG · POLYGRAPH', 'bold 40px Arial']], 0.28, 0.09, -0.14, 0.34, 0.266, { parent: eegCart, w: 416, h: 104 });
    ring(0.115, 0.019, M.black, 0.315, 0.56, 0, { parent: eegCart, ry: Math.PI / 2 });
    pb(0.3, 0.24, 0.035, M.canvasCart, -0.14, 0.34, 0.245, { parent: eegCart });
    // 布车绑带/标签/侧袋（随车动）
    for (const x of [-0.2, 0.2]) { pb(0.055, 0.72, 0.018, M.darkSteel, x, 0.6, 0.49, { parent: cart }); pb(0.055, 0.72, 0.018, M.darkSteel, x, 0.6, -0.49, { parent: cart }); }
    plane(0.22, 0.14, tagMat, 0, 0.84, 0.5, { parent: cart });
    pb(0.02, 0.32, 0.42, M.canvasCart, 0.345, 0.62, 0, { parent: cart });
    // 北支挡条黄黑条
    for (let i = 0; i < 6; i++) pb(0.19, 0.13, 0.014, i % 2 ? M.black : M.safetyYellow, 12.08 + i * 0.37, 0.35, -6.042);

    // ---- 洗衣侧廊：布袋束口/吊牌、东墙管道阀门、拖把桶、湿地警示牌 ----
    for (let i = 0; i < 3; i++) {
      const z = 4.0 + i * 0.6;
      cyl(0.085, 0.17, 0.2, M.canvasCart, 12.1, 0.79, z);
      ring(0.098, 0.019, M.darkSteel, 12.1, 0.755, z, { rx: Math.PI / 2 });
      plane(0.17, 0.11, tagMat, 12.362, 0.5, z, { ry: Math.PI / 2 });
    }
    signPlate([['LINEN EXCHANGE', 'bold 46px Arial'], ['BAGS OUT BY 21:00', 'bold 36px Arial']], 0.92, 0.36, 11.888, 1.95, 4.6, { ry: Math.PI / 2, w: 640, h: 240 });
    cyl(0.046, 0.046, 7.8, M.rustSteel, 14.02, 2.56, 6.3, { rx: Math.PI / 2 });
    for (const z of [3.2, 6.3, 9.4]) cyl(0.072, 0.072, 0.045, M.rustSteel, 14.02, 2.56, z, { rx: Math.PI / 2 });
    cyl(0.036, 0.036, 1.75, M.rustSteel, 14.02, 1.72, 9.85);
    ring(0.105, 0.016, M.redPaint, 13.9, 1.88, 9.85, { ry: Math.PI / 2 });
    pb(0.02, 0.2, 0.024, M.redPaint, 13.9, 1.88, 9.85); pb(0.02, 0.024, 0.2, M.redPaint, 13.9, 1.88, 9.85);
    cyl(0.175, 0.145, 0.31, M.safetyYellow, 12.2, 0.155, 6.38);
    pb(0.26, 0.17, 0.21, M.darkSteel, 12.2, 0.38, 6.38);
    cyl(0.014, 0.014, 1.38, M.palletWood, 12.13, 0.88, 6.22, { rz: 0.3, rx: 0.12 });
    ball(0.095, M.linen, 12.24, 0.44, 6.4, { s: [1, 1.35, 1] });
    const wetSignMat = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide, map: signTex([['CAUTION', 'bold 58px Arial'], ['WET FLOOR', 'bold 52px Arial']], { w: 384, h: 256, bg: '#d8ae22', fg: '#1c1c1c' }) });
    plane(0.36, 0.54, wetSignMat, 12.22, 0.26, 9.5, { rx: 0.3 });
    plane(0.36, 0.54, wetSignMat, 12.22, 0.26, 9.66, { rx: -0.3, ry: Math.PI });

    // ---- 00E 维修门：门面五金/观察窗/推杆/踢脚/锈痕、支杆反光带/支座、停靠槽警戒牌、墙面霉斑、门灯罩笼 ----
    for (const y of [0.45, 1.1, 1.78]) {
      cyl(0.027, 0.027, 0.18, M.darkSteel, 0.015, y, -0.058, { parent: mDoorPivot });
      pb(0.08, 0.14, 0.016, M.railSteel || M.steel, 0.07, y, -0.043, { parent: mDoorPivot });
    }
    pb(0.37, 0.47, 0.028, M.darkSteel, 0.6, 1.58, -0.046, { parent: mDoorPivot });
    plane(0.29, 0.39, wireGlassMat, 0.6, 1.58, -0.062, { parent: mDoorPivot, ry: Math.PI });
    cyl(0.021, 0.021, 0.82, M.railSteel || M.steel, 0.6, 1.02, -0.14, { parent: mDoorPivot, rz: Math.PI / 2 });
    for (const x of [0.23, 0.97]) pb(0.055, 0.1, 0.1, M.darkSteel, x, 1.02, -0.09, { parent: mDoorPivot });
    plane(1.08, 0.34, kickMat, 0.6, 0.19, -0.041, { parent: mDoorPivot, ry: Math.PI });
    signPlate([['SERVICE EXIT', 'bold 58px Arial'], ['AUTHORIZED ONLY', 'bold 42px Arial']], 0.66, 0.26, 0.6, 2.0, -0.045, { parent: mDoorPivot, ry: Math.PI, bg: '#7e1a14', fg: '#f2ead2', w: 512, h: 200 });
    plane(0.22, 0.85, stainMat, 0.17, 0.72, -0.04, { parent: mDoorPivot, ry: Math.PI });
    plane(0.18, 0.7, stainMat, 1.04, 0.66, -0.04, { parent: mDoorPivot, ry: Math.PI });
    pb(0.44, 0.026, 0.026, M.railSteel || M.steel, 0.44, 2.13, -0.09, { parent: mDoorPivot, rz: 0.16 });
    pb(0.16, 0.03, 0.03, M.darkSteel, 1.06, 0.9, -0.085, { parent: mDoorPivot });
    cyl(0.028, 0.028, 0.08, M.black, 0, -0.11, 0, { parent: strutPivot });
    cyl(0.028, 0.028, 0.055, new THREE.MeshStandardMaterial({ color: 0xf2f2ea, emissive: 0x9a9a92, emissiveIntensity: 0.4, roughness: 0.35 }), 0, -0.27, 0, { parent: strutPivot });
    pb(0.11, 0.15, 0.055, M.darkSteel, 0, 0.03, 0.032, { parent: strutPivot });
    cyl(0.018, 0.018, 0.12, M.railSteel || M.steel, 0, 0, 0, { parent: strutPivot, rz: Math.PI / 2 });
    cyl(0.046, 0.052, 0.02, M.darkSteel, 0, -0.438, 0, { parent: strutPivot });
    plane(0.42, 0.3, hazardMat, slotPos.x, 0.0035, slotPos.z, { rx: -Math.PI / 2, rz: -SLOT_ANGLE });
    pb(0.37, 0.014, 0.25, M.darkSteel, slotPos.x, 0.007, slotPos.z, { ry: -SLOT_ANGLE });
    plane(0.55, 2.3, stainMat, 12.07, 1.5, 10.884, { ry: Math.PI });
    plane(0.55, 2.2, stainMat, 13.93, 1.45, 10.884, { ry: Math.PI });
    plane(1.15, 2.5, stainMat, 11.92, 1.55, 10.15, { ry: Math.PI / 2 });
    plane(1.15, 2.5, stainMat, 14.08, 1.55, 10.15, { ry: -Math.PI / 2 });
    plane(0.85, 0.85, moldMat, 12.1, 0.42, 10.882, { ry: Math.PI });
    plane(0.85, 0.85, moldMat, 13.9, 0.42, 10.882, { ry: Math.PI });
    plane(0.9, 0.9, moldMat, 11.918, 0.45, 9.7, { ry: Math.PI / 2 });
    plane(1.5, 1.1, decalMat(ctex(192, 144, (g, w, h) => {   // 门前湿脚印 + 水渍
      g.clearRect(0, 0, w, h);
      const gr = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(20,26,26,.5)'); gr.addColorStop(1, 'rgba(20,26,26,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { g.save(); g.translate(28 + i * 17, h / 2 + (i % 2 ? 17 : -17)); g.rotate(Math.PI / 2 + (DR() - 0.5) * 0.3); g.fillStyle = `rgba(14,18,16,${0.4 + DR() * 0.3})`; g.beginPath(); g.ellipse(0, 0, 11, 4.6, 0, 0, TAU); g.fill(); g.restore(); }
    })), 13.0, 0.004, 10.15, { rx: -Math.PI / 2, ro: 1 });
    cyl(0.02, 0.02, 0.34, M.darkSteel, 13.0, 2.6, 10.76, { rx: Math.PI / 2 });
    cyl(0.05, 0.14, 0.13, M.darkSteel, 13.0, 2.59, 10.6, { open: true });
    ring(0.088, 0.008, M.darkSteel, 13.0, 2.5, 10.6, { rx: Math.PI / 2 });
    ring(0.088, 0.008, M.darkSteel, 13.0, 2.5, 10.6);
  }

  // ---- 建筑外壳（从室外看）：白色预制板墙，一排暗窗
  const shell = new THREE.Group(); scene.add(shell);
  const shellBox = (w, h, d, x, y, z) => { const bg = new THREE.BoxGeometry(w, h, d), bu = bg.attributes.uv; for (let i = 0; i < bu.count; i++) { const f = Math.floor(i / 4), sx = f < 2 ? d : w, sy = f === 2 || f === 3 ? d : h; bu.setXY(i, bu.getX(i) * sx, bu.getY(i) * sy); } const m = new THREE.Mesh(bg, M.exterior); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; shell.add(m); return m; };
  shellBox(38.4, 7, 0.3, -6.8, 3.5, 11.25);                                  // 南立面（维修门左边）
  shellBox(40, 7, 0.3, 33.6, 3.5, 11.25);                                    // 右边
  shellBox(1.2, 4.8, 0.3, 13.0, 4.6, 11.25);                                 // 门头
  S.solids.push([-26, 11.1, 12.38, 11.42], [13.62, 11.1, 54, 11.42]);           // 外立面（镜头 / 人都不能穿）
  shellBox(80, 0.4, 22, 13.0, 7.2, 0.3);                                     // 屋顶
  for (let i = 0; i < 14; i++) {
    const x = -22 + i * 4.2; if (Math.abs(x - 13) < 2.5) continue;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.0), new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.1, metalness: 0.4, envMapIntensity: 1.2, emissive: i % 5 === 2 ? 0x2a3a30 : 0x000000 }));
    w.position.set(x, 4.6, 11.41); shell.add(w);
  }
  const labSign = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.0), new THREE.MeshStandardMaterial({
    map: signTexture([{ text: 'HAWKINS NATIONAL LABORATORY', font: 'bold 76px Arial' }, { text: 'U.S. DEPARTMENT OF ENERGY', font: '42px Arial' }], { w: 1400, h: 220, bg: '#e9e6dc', fg: '#1d2c44', border: null }), roughness: 0.6 }));
  labSign.position.set(26, 2.6, 11.41); shell.add(labSign);
  // 屋顶的排气管（冒白汽）
  const vents = [];
  for (const x of [2, 20, 31]) { const v = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.6, 14), M.darkSteel); v.position.set(x, 7.6, 9); shell.add(v); vents.push(new THREE.Vector3(x, 8.5, 9)); }

  // =====================================================================
  //  室外
  // =====================================================================
  const WL = makeWetLights();
  wetify(M.concrete, WL, { wet: 0.75, pud: 0.12, pudScale: 0.9, glint: 0.7, macro: 0.3 });
  // 月亮：在树坡后面偏西的高处（镜头大多朝南看 → 月光从背后勾出树、围栏、人的轮廓）
  const moonDir = new THREE.Vector3(-0.32, 0.4, 0.86).normalize();
  // 天空：深蓝的夜空 + 被月亮照亮边缘的云 + 北边镇上一点橘色的地平线光（树的剪影要靠它读出来）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uMoon: { value: moonDir }, uT: WL.uWT },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`uniform vec3 uMoon; uniform float uT; varying vec3 vD;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + vec2(1., 1.)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(vec3(0.020, 0.030, 0.052), vec3(0.0035, 0.006, 0.013), smoothstep(-0.02, 0.55, y));
        float m = max(dot(d, uMoon), 0.);
        vec2 q = d.xz / max(y + 0.12, 0.04) * 0.9 + vec2(uT * 0.006, uT * 0.002);
        float cl = n2(q) * 0.55 + n2(q * 2.3 + 4.1) * 0.3 + n2(q * 5.1 + 1.3) * 0.15;
        cl = smoothstep(0.38, 0.78, cl) * smoothstep(-0.03, 0.12, y);
        vec3 cc = vec3(0.016, 0.022, 0.034) * (0.5 + 4.0 * pow(m, 5.)) + vec3(0.05, 0.065, 0.09) * pow(m, 14.) * 2.0;
        c = mix(c, cc, cl * 0.92);
        c += vec3(0.55, 0.65, 0.85) * (smoothstep(0.99955, 0.9997, m) * 5. * (1. - cl * 0.9) + pow(m, 60.) * 0.05 + pow(m, 8.) * 0.018);
        c += vec3(0.05, 0.026, 0.01) * pow(1. - abs(y), 10.) * smoothstep(0.3, -0.9, d.z);
        vec2 sp2 = vec2(atan(d.x, d.z) * 40., y * 90.); float st = step(0.9985, h2(floor(sp2))) * smoothstep(0.08, 0.4, y) * (1. - cl);   // 三轮：云缝星点
        c += vec3(0.5, 0.58, 0.75) * st * (0.35 + 0.65 * h2(floor(sp2) + 7.));
        c *= smoothstep(-0.25, 0.0, y) * 0.8 + 0.2;
        gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; sky.userData.dyn = true; sky.visible = false; sky.position.set(18, 0, 30); scene.add(sky);
  // 地形：服务区平地（y=0）→ z>30 树坡往下 → 公路路堤（z 49–55，y −1.2）→ 涵洞所在的沟（y −4）
  const CUL = { x: 20, zMouth: 48.4, r: 0.95 };
  function groundY(x, z) {
    if (z < 11.6) return 0;
    let y = 0;
    if (z > 30) { const k = THREE.MathUtils.smoothstep(z, 30, 46); y = -4 * k; }
    // 公路路堤
    const road = z > 46 ? THREE.MathUtils.smoothstep(z, 46.5, 49.5) * (1 - THREE.MathUtils.smoothstep(z, 54.5, 57.5)) : 0;
    y = THREE.MathUtils.lerp(y, -1.2, road);
    // 涵洞口前的槽：|x−20| < 1.7、z ∈ [44, 48.4] 保持沟底高度
    const cx = Math.abs(x - CUL.x);
    if (z > 43 && z < CUL.zMouth + 0.05 && cx < 2.2) {
      const k = (1 - THREE.MathUtils.smoothstep(cx, 1.5, 2.2)) * THREE.MathUtils.smoothstep(z, 43, 45);
      y = THREE.MathUtils.lerp(y, -4, k);
    }
    // 起伏
    y += (Math.sin(x * 0.37) * Math.cos(z * 0.29) + Math.sin(x * 0.11 + z * 0.17)) * 0.12 * (z > 31 ? 1 : 0.2);
    return y;
  }
  // 走路用的高度：涵洞管子里是管底（地形网格本身不挖，路堤照常盖在管子上面）
  const walkY = (x, z) => (Math.abs(x - CUL.x) < CUL.r && z > CUL.zMouth - 0.1 && z < CUL.zMouth + 10) ? -3.95 : groundY(x, z);
  S.groundY = walkY;
  const GW = 90, GD = 62, gseg = [180, 124];
  const gGeo = new THREE.PlaneGeometry(GW, GD, gseg[0], gseg[1]); gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position, gcol = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + 15, z = gp.getZ(i) + 11.35 + GD / 2;
    gp.setY(i, groundY(x, z)); gp.setX(i, x); gp.setZ(i, z);
    // 顶点色：服务区是碎石和湿泥，树坡是落叶，沟底是积水的深色
    const wet = z > 44 && z < 49 ? 0.5 : 0;
    // 服务区：湿碎石 / 旧水泥（深灰）；树坡：湿落叶和泥；沟底更深
    const hj = Math.abs(Math.sin(Math.floor(x * 0.8) * 127.1 + Math.floor(z * 0.8) * 311.7) * 43758.5453) % 1;   // 四轮B：1.25 m 格随机色块
    const n = 0.8 + 0.32 * (Math.sin(x * 1.7 + z * 0.9) * Math.sin(x * 0.6 - z * 1.3) * 0.5 + 0.5) + (hj - 0.5) * 0.16;
    const c = z < 29 ? [0.5 * n, 0.5 * n, 0.48 * n] : [(0.44 - wet * 0.13) * n, (0.4 - wet * 0.11) * n, (0.33 - wet * 0.08) * n];   // 修丑轮：顶点色去暖压暗，落叶不再橙   // 二轮：贴图压深后顶点色抬回，细节可见
    gcol.set(c, i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(gcol, 3));
  gGeo.computeVertexNormals();
  const gTex = groundTexture(); gTex.repeat.set(GW / 4.6, GD / 4.6);   // 四轮B：平铺周期 4→4.6 m，配合 macro 色块错开重复
  const gUv = gGeo.attributes.uv; for (let i = 0; i < gUv.count; i++) gUv.setXY(i, gUv.getX(i) * GW / 4.6, gUv.getY(i) * GD / 4.6);
  gTex.repeat.set(1, 1);
  const groundMat = wetify(new THREE.MeshStandardMaterial({ map: gTex, vertexColors: true, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 }), WL, { wet: 1, pud: 0.42, pudScale: 0.32, glint: 1, zFade: 29.5, zK: 0.5, macro: 1 });
  const ground = new THREE.Mesh(gGeo, groundMat); ground.receiveShadow = true; scene.add(ground);
  // 外围延伸地面：主地形四周再铺 400×280 m（同材质、UV 对齐、接缝处高度一致），雾里看不到地图边
  {
    const X0 = -190, Z0 = -28.65, OW = 400, OD = 280, step = 2;
    const og = new THREE.PlaneGeometry(OW, OD, OW / step, OD / step); og.rotateX(-Math.PI / 2);
    const op = og.attributes.position, ou = og.attributes.uv, oc = new Float32Array(op.count * 3);
    for (let i = 0; i < op.count; i++) {
      const x = op.getX(i) + X0 + OW / 2, z = op.getZ(i) + Z0 + OD / 2, e = 1e-3;
      const inMain = x > -30 + e && x < 60 - e && z > 11.35 + e && z < 73.35 - e;
      op.setXYZ(i, x, groundY(x, z) - (inMain || z < 11.35 - e ? 0.5 : 0), z);
      ou.setXY(i, (x + 30) / 4.6, (73.35 - z) / 4.6);
      const hj = Math.abs(Math.sin(Math.floor(x * 0.8) * 127.1 + Math.floor(z * 0.8) * 311.7) * 43758.5453) % 1;   // 四轮B：1.25 m 格随机色块
    const n = 0.8 + 0.32 * (Math.sin(x * 1.7 + z * 0.9) * Math.sin(x * 0.6 - z * 1.3) * 0.5 + 0.5) + (hj - 0.5) * 0.16;
      const base = z < 29 ? [0.5, 0.5, 0.48] : [0.44, 0.4, 0.33];   // 修丑轮：同主地形
      const dOut = Math.max(-30 - x, x - 60, 11.35 - z, z - 73.35, 0), gk = Math.min(1, dOut / 14);
      const g = 0.5 + 0.5 * Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.05);
      const grass = [0.16 + 0.04 * g, 0.2 + 0.04 * g, 0.13];   // 修丑轮：远景草地深墨绿
      oc.set([0, 1, 2].map(k => (base[k] + (grass[k] - base[k]) * gk) * n), i * 3);
    }
    og.setAttribute('color', new THREE.BufferAttribute(oc, 3)); og.computeVertexNormals();
    const outerGround = new THREE.Mesh(og, groundMat); outerGround.receiveShadow = true;
    outerGround.raycast = () => {}; outerGround.userData.dyn = true; scene.add(outerGround);
  }
  // 维修门外的水泥坡（带扶手）
  // 二轮：坡道专用湿混凝土（深冷灰/伸缩缝/裂纹/骨料/油渍/边缘磨损 + 粗糙度图里的积水低粗糙斑块），不再是粉色平板
  const rampMat = (() => {
    const S2 = 512, c = canvas(S2), g = c.getContext('2d'), rc = canvas(S2), rg = rc.getContext('2d'), hc = canvas(S2), hg = hc.getContext('2d'), R = lrng(31415);
    g.fillStyle = '#43474a'; g.fillRect(0, 0, S2, S2); rg.fillStyle = '#969696'; rg.fillRect(0, 0, S2, S2); hg.fillStyle = '#8a8a8a'; hg.fillRect(0, 0, S2, S2);
    for (let i = 0; i < 9000; i++) { const v = 46 + R() * 72; g.fillStyle = `rgba(${v | 0},${v * 1.03 | 0},${v * 1.05 | 0},${0.3 + R() * 0.45})`; g.fillRect(R() * S2, R() * S2, 1.6 + R() * 3, 1.6 + R() * 3); }
    for (let i = 0; i < 26; i++) { const x = R() * S2, y = R() * S2, r = 34 + R() * 120, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(18,22,24,${0.22 + R() * 0.26})`); gr.addColorStop(1, 'rgba(18,22,24,0)'); g.fillStyle = gr; g.fillRect(0, 0, S2, S2); }   // 湿斑
    for (let i = 0; i < 12; i++) { const x = R() * S2, y = R() * S2, r = 26 + R() * 86;   // 积水洼：颜色更深 + 粗糙度砸到近镜面
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,14,17,.62)'); gr.addColorStop(0.8, 'rgba(10,14,17,.4)'); gr.addColorStop(1, 'rgba(10,14,17,0)'); g.fillStyle = gr; g.fillRect(0, 0, S2, S2);
      const gr2 = rg.createRadialGradient(x, y, 0, x, y, r); gr2.addColorStop(0, 'rgba(12,12,12,.96)'); gr2.addColorStop(0.8, 'rgba(30,30,30,.75)'); gr2.addColorStop(1, 'rgba(30,30,30,0)'); rg.fillStyle = gr2; rg.fillRect(0, 0, S2, S2); }
    g.lineCap = 'round';
    for (let i = 0; i < 18; i++) { let x = R() * S2, y = R() * S2; g.strokeStyle = `rgba(16,18,18,${0.5 + R() * 0.4})`; hg.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = hg.lineWidth = 1.4 + R() * 2; g.beginPath(); hg.beginPath(); g.moveTo(x, y); hg.moveTo(x, y);
      for (let k = 0; k < 7; k++) { x += (R() - 0.5) * 96; y += (R() - 0.5) * 96; g.lineTo(x, y); hg.lineTo(x, y); } g.stroke(); hg.stroke(); }
    for (const f of [1 / 3, 2 / 3]) {   // 伸缩缝：深槽 + 一侧亮边（颜色/粗糙/高度三张图同步）
      g.fillStyle = 'rgba(12,14,14,.92)'; g.fillRect(0, f * S2 - 3.5, S2, 7); g.fillRect(f * S2 - 3.5, 0, 7, S2);
      g.fillStyle = 'rgba(205,212,210,.28)'; g.fillRect(0, f * S2 + 3.5, S2, 2.4); g.fillRect(f * S2 + 3.5, 0, 2.4, S2);
      rg.fillStyle = '#c4c4c4'; rg.fillRect(0, f * S2 - 4, S2, 8); rg.fillRect(f * S2 - 4, 0, 8, S2);
      hg.fillStyle = '#1c1c1c'; hg.fillRect(0, f * S2 - 4, S2, 8); hg.fillRect(f * S2 - 4, 0, 8, S2);
    }
    const eg = g.createLinearGradient(0, 0, 0, S2);   // 边缘磨损发亮 + 两侧泥水渍
    g.strokeStyle = 'rgba(196,202,198,.34)'; g.lineWidth = 13; g.strokeRect(6, 6, S2 - 12, S2 - 12);
    g.strokeStyle = 'rgba(30,34,30,.5)'; g.lineWidth = 30; g.strokeRect(15, 15, S2 - 30, S2 - 30);
    for (let i = 0; i < 8; i++) { const x = R() * S2, y = R() * S2, r = 12 + R() * 34, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(8,8,10,${0.4 + R() * 0.35})`); gr.addColorStop(1, 'rgba(8,8,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, S2, S2); }   // 油渍
    const m = new THREE.MeshStandardMaterial({ map: tex(c), roughnessMap: tex(rc, [1, 1], false), normalMap: tex(normalFrom(hc, 3), [1, 1], false), roughness: 1, metalness: 0, envMapIntensity: 0.95 });
    return wetify(m, WL, { wet: 1, pud: 0.62, pudScale: 1.5, glint: 1.4, macro: 0.5 });
  })();
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 2.6), rampMat); ramp.position.set(13.0, -0.075, 12.7); ramp.castShadow = true; ramp.receiveShadow = true; scene.add(ramp);
  for (const x of [11.95, 14.05]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 2.6, 10), M.rustSteel); rail.rotation.x = Math.PI / 2; rail.position.set(x, 0.95, 12.85); rail.castShadow = true; scene.add(rail); for (const z of [11.8, 13.9]) S.box(0.045, 0.95, 0.045, M.rustSteel, x, 0.48, z, { cast: false }); }
  // 楼边的大垃圾箱、一摞货板、几个油桶：躲白车车灯的掩体
  const dumpM = new THREE.MeshStandardMaterial({ color: 0x4d6355, map: M.rustSteel.map, roughness: 0.62, metalness: 0.2 });   // 二轮：锈 streak 贴图
  S.box(2.9, 1.3, 1.1, dumpM, 9.2, 0.65, 13.3, { solid: true });   // 三轮：垃圾箱加长，斜射车灯下掩体真挡得住（2.0m 时射线擦北缘，CI 实测 sus 涨满）
  S.box(3.0, 0.08, 1.2, dumpM, 9.2, 1.36, 13.3);
  for (let k = 0; k < 6; k++) S.box(1.2, 0.14, 1.0, M.palletWood, 16.8, 0.07 + k * 0.15, 13.4 + (k % 2) * 0.05, { solid: k === 0 });
  for (const [x, z] of [[20.6, 13.0], [21.3, 13.2], [20.9, 13.8]]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0xa8765c, map: M.rustSteel.map, roughness: 0.58, metalness: 0.35 })); d.position.set(x, 0.45, z); d.castShadow = true; d.receiveShadow = true; scene.add(d); S.solids.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3]); }  // 服务车道（沥青，湿）
  const asp = asphaltTexture(); asp.repeat.set(14, 1); asp.rotation = 0;
  const road1 = new THREE.Mesh(new THREE.PlaneGeometry(80, 5), wetify(new THREE.MeshStandardMaterial({ map: asp, roughness: 0.42, metalness: 0.0, envMapIntensity: 1.5, color: 0xb8bcbe }), WL, { wet: 1, pud: 0.64, pudScale: 0.42, glint: 1.5, macro: 0.8 }));
  road1.rotation.x = -Math.PI / 2; road1.position.set(15, 0.02, 17); road1.receiveShadow = true; scene.add(road1);
  // 公路（路堤上）
  const asp2 = asphaltTexture(); asp2.repeat.set(20, 1);
  const road2 = new THREE.Mesh(new THREE.PlaneGeometry(110, 6), wetify(new THREE.MeshStandardMaterial({ map: asp2, roughness: 0.42, envMapIntensity: 1.4, color: 0xa8abad }), WL, { wet: 1, pud: 0.58, pudScale: 0.42, glint: 1.45, macro: 0.8 }));
  road2.rotation.x = -Math.PI / 2; road2.position.set(15, -1.17, 52); road2.receiveShadow = true; scene.add(road2);
  // 护栏柱
  for (let x = -30; x < 60; x += 3) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.12), new THREE.MeshStandardMaterial({ color: 0xd8d4c6, roughness: 0.6 })); p.position.set(x, -0.8, 48.8); p.castShadow = true; scene.add(p); }

  // ---- 西南围栏：z = 30，x ∈ [-12, 48]，3 m 高，顶上三道刺铁丝；松掉的网片在 x ∈ [17.2, 18.8]
  const FENCE_Z = 30, GAP = [17.2, 18.8];
  const fTex = fenceTexture(); fTex.repeat.set(1, 1);
  const fenceMat = new THREE.MeshStandardMaterial({ map: fTex, alphaTest: 0.3, transparent: false, side: THREE.DoubleSide, roughness: 0.42, metalness: 0.38, color: 0xc6ccc4 });   // 二轮：网面提亮去金   // 审计修复：alphaTest 0.5+金属0.7 远处整片消失
  const fenceSeg = (x0, x1) => {
    const g = new THREE.PlaneGeometry(x1 - x0, 3, 1, 1);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / 0.09, uv.getY(i) * 3 / 0.09)   // 二轮：菱格加密变小;
    const m = new THREE.Mesh(g, fenceMat); m.position.set((x0 + x1) / 2, 1.5, FENCE_Z); m.castShadow = true; m.userData.noCam = true; scene.add(m);   // 网片不挡镜头
    S.solids.push([x0, FENCE_Z - 0.06, x1, FENCE_Z + 0.06]);
  };
  fenceSeg(-12, GAP[0]); fenceSeg(GAP[1], 48);
  // 网片上半截（固定）
  const gapTopG = new THREE.PlaneGeometry(GAP[1] - GAP[0], 1.75); const gtu = gapTopG.attributes.uv; for (let i = 0; i < gtu.count; i++) gtu.setXY(i, gtu.getX(i) * 1.6 / 0.09, gtu.getY(i) * 1.75 / 0.09);
  const gapTop = new THREE.Mesh(gapTopG, fenceMat); gapTop.position.set((GAP[0] + GAP[1]) / 2, 3 - 0.875, FENCE_Z); gapTop.userData.noCam = true; scene.add(gapTop);
  // 脱开的下半截网片：铰在 y = 1.25 那条横杆上，能向外（+z）翻起
  const flapPivot = new THREE.Group(); flapPivot.position.set((GAP[0] + GAP[1]) / 2, 1.25, FENCE_Z); scene.add(flapPivot);
  const flapG = new THREE.PlaneGeometry(GAP[1] - GAP[0], 1.25); const flu = flapG.attributes.uv; for (let i = 0; i < flu.count; i++) flu.setXY(i, flu.getX(i) * 1.6 / 0.09, flu.getY(i) * 1.25 / 0.09);
  const flap = new THREE.Mesh(flapG, fenceMat); flap.position.y = -0.625; flap.castShadow = true; flap.userData.noCam = true; flapPivot.add(flap);
  const flapBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, GAP[1] - GAP[0], 8), M.rustSteel); flapBar.rotation.z = Math.PI / 2; flapBar.position.y = -1.22; flapPivot.add(flapBar);
  const flapSolid = [GAP[0], FENCE_Z - 0.06, GAP[1], FENCE_Z + 0.06];
  S.solids.push(flapSolid);
  // 网片下摆挂着的一小片白布（钻过去时病号服被挂下来的那块，先藏着）
  const rag = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.09), new THREE.MeshStandardMaterial({ color: 0xe8ecef, roughness: 0.95, side: THREE.DoubleSide }));
  rag.position.set(0.3, -1.12, 0.03); rag.visible = false; flapPivot.add(rag);
  // 立柱、横杆、刺铁丝、外侧的树根（网片要顶到这块硬边上）
  for (let x = -12; x <= 48; x += 3.2) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 10), M.rustSteel); p.position.set(x, 1.7, FENCE_Z); p.castShadow = true; scene.add(p); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.04), M.rustSteel); arm.position.set(x, 3.55, FENCE_Z + 0.15); arm.rotation.x = 0.7; scene.add(arm); }
  for (const x of GAP) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 10), M.rustSteel); p.position.set(x, 1.7, FENCE_Z); scene.add(p); }
  for (const y of [1.25, 2.98]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 60, 8), M.rustSteel); r.rotation.z = Math.PI / 2; r.position.set(18, y, FENCE_Z); scene.add(r); }
  for (let k = 0; k < 3; k++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 60, 4), M.darkSteel); w.rotation.z = Math.PI / 2; w.position.set(18, 3.35 + k * 0.13, FENCE_Z + 0.25 + k * 0.08); scene.add(w); }
  const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), new THREE.MeshStandardMaterial({ map: signTexture([{ text: 'WARNING', font: 'bold 70px Arial' }, { text: 'RESTRICTED AREA', font: 'bold 44px Arial' }, { text: 'U.S. GOVERNMENT PROPERTY', font: '30px Arial' }], { w: 512, h: 330, bg: '#f2efe5', fg: '#a3160f' }), roughness: 0.6, side: THREE.DoubleSide }));
  warn.position.set(21.5, 1.8, FENCE_Z - 0.03); scene.add(warn);
  const root = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, 1.2, 10), M.bark);
  root.rotation.z = Math.PI / 2 - 0.2; root.position.set(18.4, 0.25, FENCE_Z + 1.05); root.castShadow = true; scene.add(root);

  // ---- 探照灯杆（服务区）、公用电线杆 + 雨棚灯（涵洞口）
  const poles = [];
  const pole = (x, z, h, color, aim = null) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, h, 12), M.poleSteel); p.position.set(x, h / 2, z); p.castShadow = true; scene.add(p);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.27, 0.42), M.poleSteel); head.position.set(x, h, z - 0.2); scene.add(head);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.18), new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 14 }));
    lens.rotation.x = Math.PI / 2 + 0.5; lens.position.set(x, h - 0.13, z - 0.1); scene.add(lens);
    poles.push({ pos: new THREE.Vector3(x, h - 0.2, z - 0.2), color, aim });
  };
  pole(6, 21, 7.5, 0xffc27e); pole(30, 21, 7.5, 0xffc27e);
  // 围栏口的保安灯：从院子这边斜着照网片 —— 网片和铁丝网被打亮，外面的树林是黑的；人走过去影子甩在网上
  pole(22.2, 26.4, 6.2, 0xffb468, new THREE.Vector3(18.4, 0, 29.6));
  // 楼外墙上的钠灯壁灯（橘黄），照出墙面和门口的湿地面
  const wallPacks = [];
  for (const x of [3.5, 13.0, 24.5]) {
    S.box(0.36, 0.22, 0.2, M.darkSteel, x, 3.05, 11.52);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.6, 1.6) })); lens.rotation.x = Math.PI / 2; lens.position.set(x, 2.935, 11.55); lens.userData.dyn = true; scene.add(lens);
    wallPacks.push({ pos: new THREE.Vector3(x, 2.85, 11.75), color: 0xff9a48 });
  }
  // 涵洞口的雨棚灯：电线杆 + 小铁皮灯罩
  const upX = 23.2, upZ = 46.2, upY = groundY(upX, upZ);
  const upole = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 7, 10), M.bark);
  upole.position.set(upX, upY + 3.5, upZ); upole.castShadow = true; scene.add(upole);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x334033, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
  shade.position.set(upX - 0.7, upY + 4.6, upZ); scene.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffd28a, emissiveIntensity: 8 }));
  bulb.position.set(upX - 0.7, upY + 4.5, upZ); scene.add(bulb);
  const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.04), M.darkSteel); arm2.position.set(upX - 0.35, upY + 4.72, upZ); scene.add(arm2);
  const shedLamp = new THREE.Vector3(upX - 0.7, upY + 4.4, upZ);

  // ---- 涵洞：水泥管 + 端墙 + 翼墙 + 沟里的水
  const culvert = new THREE.Group(); scene.add(culvert);
  const pipeG = new THREE.CylinderGeometry(CUL.r + 0.12, CUL.r + 0.12, 10, 28, 1, true); pipeG.rotateX(Math.PI / 2);
  const pipeIn = new THREE.CylinderGeometry(CUL.r, CUL.r, 10, 28, 1, true); pipeIn.rotateX(Math.PI / 2);
  const pipeMat = new THREE.MeshStandardMaterial({ map: ct.map, normalMap: ct.normalMap, roughness: 0.9, side: THREE.BackSide, color: 0x55544e });
  const pipe = new THREE.Mesh(pipeIn, pipeMat); pipe.position.set(CUL.x, -4 + CUL.r - 0.15, CUL.zMouth + 5); pipe.receiveShadow = true; culvert.add(pipe);
  const pipeOut = new THREE.Mesh(pipeG, M.concrete); pipeOut.position.copy(pipe.position); culvert.add(pipeOut);
  // 端墙（中间挖一个圆洞）
  const hw = new THREE.Shape(); hw.moveTo(-3, -0.4); hw.lineTo(3, -0.4); hw.lineTo(3, 2.9); hw.lineTo(-3, 2.9); hw.lineTo(-3, -0.4);
  const hole = new THREE.Path(); hole.absarc(0, CUL.r - 0.15, CUL.r + 0.05, 0, TAU, true); hw.holes.push(hole);
  const hwG = new THREE.ExtrudeGeometry(hw, { depth: 0.35, bevelEnabled: false });
  const headwall = new THREE.Mesh(hwG, M.concrete); headwall.position.set(CUL.x, -4, CUL.zMouth - 0.1); headwall.castShadow = true; headwall.receiveShadow = true; culvert.add(headwall);
  for (const s of [-1, 1]) { const ww = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, 4), M.concrete); ww.position.set(CUL.x + s * 2.2, -3.2, CUL.zMouth - 2.0); ww.rotation.y = s * 0.25; ww.castShadow = true; ww.receiveShadow = true; culvert.add(ww); S.solids.push([CUL.x + s * 2.2 - 0.3, CUL.zMouth - 4, CUL.x + s * 2.2 + 0.3, CUL.zMouth]); }
  // 涵洞内碰撞（两侧壁）
  S.solids.push([CUL.x - CUL.r - 0.4, CUL.zMouth, CUL.x - CUL.r + 0.1, CUL.zMouth + 10]);
  S.solids.push([CUL.x + CUL.r - 0.1, CUL.zMouth, CUL.x + CUL.r + 0.4, CUL.zMouth + 10]);
  S.solids.push([CUL.x - 2.5, CUL.zMouth - 0.12, CUL.x - CUL.r - 0.05, CUL.zMouth + 0.3]);
  S.solids.push([CUL.x + CUL.r + 0.05, CUL.zMouth - 0.12, CUL.x + 2.5, CUL.zMouth + 0.3]);
  // 沟里的积水（会被雨点打出涟漪的镜面）
  const waterMat = wetify(new THREE.MeshStandardMaterial({ color: 0x0a0f12, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.8 }), WL, { wet: 1, pud: 1, pudScale: 1, glint: 1.4 });
  const ditch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 12), waterMat); ditch.rotation.x = -Math.PI / 2; ditch.position.set(CUL.x, -3.96, CUL.zMouth + 2); scene.add(ditch);
  const ditch2 = new THREE.Mesh(new THREE.PlaneGeometry(30, 2.6), waterMat); ditch2.rotation.x = -Math.PI / 2; ditch2.position.set(CUL.x, -3.95, 45.6); scene.add(ditch2);
  { // 三轮：涵洞内部——管节接缝环/水位藻线/管底水流/碎石落叶，进去不再光滑水泥筒
    const ringM = new THREE.MeshStandardMaterial({ color: 0x3a3d38, roughness: 0.85 });
    for (let k = 0; k < 5; k++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(CUL.r - 0.015, 0.028, 8, 36), ringM);
      r.position.set(CUL.x, -4 + CUL.r - 0.15, CUL.zMouth + 1.2 + k * 1.9); r.receiveShadow = true; r.userData.prop = true; culvert.add(r);
    }
    const algae = new THREE.Mesh(new THREE.CylinderGeometry(CUL.r - 0.01, CUL.r - 0.01, 10, 28, 1, true, Math.PI * 1.15, Math.PI * 0.7),
      new THREE.MeshStandardMaterial({ color: 0x1e2e20, roughness: 0.55, side: THREE.BackSide, transparent: true, opacity: 0.75 }));
    algae.geometry.rotateX(Math.PI / 2); algae.position.copy(pipe.position); algae.userData.prop = true; culvert.add(algae);
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 10.5), waterMat);
    stream.rotation.x = -Math.PI / 2; stream.position.set(CUL.x, -3.93, CUL.zMouth + 5); scene.add(stream);
    const debM = new THREE.MeshStandardMaterial({ color: 0x2c2a24, roughness: 1, flatShading: true });
    for (let k = 0; k < 26; k++) {
      const d = new THREE.Mesh(new THREE.DodecahedronGeometry(0.03 + (k % 5) * 0.014, 0), debM);
      const a = (k * 2.399) % 1 - 0.5;
      d.position.set(CUL.x + a * 1.3, -3.94, CUL.zMouth + 0.4 + (k * 0.37) % 9.4);
      d.rotation.set(k, k * 2.1, k * 0.7); d.userData.prop = true; culvert.add(d);
    }
  }

  // ---- 白色厢式货车（无标识）
  const van = buildVan(M);
  van.position.set(44, 0, 17); van.rotation.y = -Math.PI / 2; scene.add(van);
  // bugfix1：真模型到了就把场景里所有程序化白车（主车 + 已克隆的伏击车）换掉；之后再克隆的直接是真模型
  const vanSwap = VAN83.then(src => { if (!src) return; const roots = []; scene.traverse(o => { if (o.name === 'vanBodyProc' && o.parent) roots.push(o.parent); }); for (const r of roots) swapVan83(r, src); }).catch(e => console.warn('van-1983 swap failed', e));

  // =====================================================================
  //  二轮大改：室外布景层（instanced 草簇/石子/落叶/刺铁丝 + 贴花 + 小道具；不加碰撞、不挡必经路线）
  // =====================================================================
  {
    const concDark = new THREE.MeshStandardMaterial({ color: 0x494f4c, map: M.rustSteel.map, roughness: 0.9 });
    const outStain = decalMat(ctex(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 18; i++) { const x = DR() * w, L = h * (0.45 + DR() * 0.55), gr = g.createLinearGradient(0, 0, 0, L); gr.addColorStop(0, `rgba(46,44,34,${0.36 + DR() * 0.34})`); gr.addColorStop(1, 'rgba(46,44,34,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + DR() * 10, L); }
      for (let i = 0; i < 12; i++) { const x = DR() * w, gr = g.createLinearGradient(0, 0, 0, h * 0.7); gr.addColorStop(0, `rgba(122,74,38,${0.25 + DR() * 0.3})`); gr.addColorStop(1, 'rgba(122,74,38,0)'); g.fillStyle = gr; g.fillRect(x, 0, 1.5 + DR() * 4, h * 0.7); }
    }));
    const inst = (geo, mat, list, o = {}) => {
      const im = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D();
      list.forEach((it, i) => {
        d.position.set(it[0], it[1], it[2]); d.rotation.set(it[3] || 0, it[4] || 0, it[5] || 0);
        if (Array.isArray(it[6])) d.scale.set(...it[6]); else d.scale.setScalar(it[6] || 1);
        d.updateMatrix(); im.setMatrixAt(i, d.matrix);
        if (it[7]) im.setColorAt(i, it[7]);
      });
      im.castShadow = !!o.cast; im.receiveShadow = true; im.userData.prop = true; scene.add(im); return im;
    };
    const cableTube = (pts, r = 0.018) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], p[1], p[2]))), 28, r, 6), M.black);
      m.userData.prop = true; scene.add(m); return m;
    };
    const route = [[13, 13.6], [14.6, 18], [16.4, 23], [17.7, 28], [18, 31.2], [18.7, 36], [19.5, 41], [20, 46.2]];
    const distRoute = (x, z) => {
      let m = 1e9;
      for (let i = 0; i < route.length - 1; i++) {
        const [ax, az] = route[i], [bx, bz] = route[i + 1], dx = bx - ax, dz = bz - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
      }
      return m;
    };
    const clearOf = (x, z, pad) => distRoute(x, z) > pad && z > 11.5 && !(x > 11.4 && x < 14.6 && z < 14.7)
      && !(z > 14.45 && z < 19.55) && !(Math.abs(x - 20) < 2.2 && z > 42.5) && !(x > 7.9 && x < 10.5 && z > 12.5 && z < 14.1);

    // ---- 建筑立面：基座/落水管/百叶/窗框/门雨棚/锈水痕 ----
    pb(42.3, 0.74, 0.1, concDark, -8.85, 0.37, 11.44); pb(42.3, 0.74, 0.1, concDark, 34.85, 0.37, 11.44);   // 基座在维修门洞处断开（门向外开的扫掠区）
    for (const x of [-10, 2, 20, 34, 46]) {
      cyl(0.056, 0.056, 6.7, M.rustSteel, x, 3.55, 11.53);
      cyl(0.056, 0.056, 0.34, M.rustSteel, x, 0.28, 11.64, { rx: Math.PI / 2.4 });
      plane(0.55, 2.6, outStain, x + 0.32, 4.6, 11.42);
    }
    for (const x of [-4, 27, 40]) pb(0.98, 0.74, 0.1, M.darkSteel, x, 2.28, 11.45);
    inst(new THREE.BoxGeometry(1, 1, 1), M.darkSteel,
      [-10, 2, 20, 34, 46].flatMap(x => [1.4, 3.4, 5.4].map(y => [x, y, 11.5, 0, 0, 0, [0.15, 0.05, 0.06]])));
    inst(new THREE.BoxGeometry(1, 1, 1), M.metalLight,
      [-4, 27, 40].flatMap(x => [0, 1, 2, 3, 4].map(k => [x, 2.04 + k * 0.125, 11.51, 0.5, 0, 0, [0.86, 0.055, 0.03]])));
    {
      const parts = [];
      for (let i = 0; i < 14; i++) {
        const x = -22 + i * 4.2; if (Math.abs(x - 13) < 2.5) continue;
        parts.push([x, 5.14, 11.43, 0, 0, 0, [2.58, 0.1, 0.08]], [x, 4.06, 11.43, 0, 0, 0, [2.58, 0.1, 0.08]],
          [x - 1.25, 4.6, 11.43, 0, 0, 0, [0.1, 1.14, 0.08]], [x + 1.25, 4.6, 11.43, 0, 0, 0, [0.1, 1.14, 0.08]],
          [x, 4.6, 11.43, 0, 0, 0, [0.065, 1.02, 0.06]], [x, 3.99, 11.48, 0, 0, 0, [2.7, 0.07, 0.18]]);
        if (i % 2 === 0) plane(0.7, 1.9, outStain, x + 0.75, 3.05, 11.42);
      }
      inst(new THREE.BoxGeometry(1, 1, 1), M.darkSteel, parts);
    }
    pb(2.15, 0.07, 1.08, M.poleSteel, 13, 2.76, 11.9, { rx: 0.16 });
    for (const x of [12.22, 13.78]) cyl(0.02, 0.02, 0.8, M.darkSteel, x, 2.48, 11.68, { rx: 0.72 });
    for (const x of [12.0, 14.0]) pb(0.045, 0.32, 0.98, M.poleSteel, x, 2.62, 11.87);
    for (const x of [3.5, 13.0, 24.5]) pb(0.48, 0.055, 0.34, M.poleSteel, x, 3.21, 11.57, { rx: -0.3 });   // 壁灯灯罩
    inst(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6), M.darkSteel,
      [3.5, 13.0, 24.5].flatMap(x => [11.47, 11.56, 11.65].map(z => [x, 2.9, z, 0, 0, Math.PI / 2, 1])));   // 防护笼

    // ---- 坡道：路缘/黄边线/排水沟格栅/积水/栏杆中横杆与接头底座 ----
    const yellowWorn = decalMat(ctex(256, 64, (g, w, h) => {
      g.fillStyle = 'rgba(140,116,52,.62)'; g.fillRect(0, 0, w, h);   // 修丑轮：黄边线压暗做旧
      for (let i = 0; i < 520; i++) { g.fillStyle = `rgba(40,40,36,${DR() * 0.8})`; g.fillRect(DR() * w, DR() * h, 3 + DR() * 7, 2 + DR() * 4); } const yr = lrng(5527); for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(40,40,36,${yr() * 0.8})`; g.fillRect(yr() * w, yr() * h, 3 + yr() * 7, 2 + yr() * 4); }
    }));
    const puddleMat = wetify(new THREE.MeshStandardMaterial({ color: 0x0c1216, roughness: 0.05, metalness: 0.12, envMapIntensity: 1.8, transparent: true, opacity: 0.92 }), WL, { wet: 1, pud: 1, pudScale: 1, glint: 1.55 });
    const puddle = (x, z, rx, rz, y = 0.015) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 26), puddleMat);
      m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.scale.set(rx, rz, 1);
      m.receiveShadow = true; m.renderOrder = 2; m.userData.prop = true; scene.add(m);
    };
    for (const x of [11.88, 14.12]) {
      pb(0.15, 0.14, 2.64, concDark, x, 0.07, 12.7);
      plane(0.1, 2.52, yellowWorn, x, 0.143, 12.7, { rx: -Math.PI / 2 });
    }
    pb(2.36, 0.055, 0.26, M.black, 13, 0.014, 14.24);
    inst(new THREE.BoxGeometry(1, 1, 1), M.rustSteel,
      Array.from({ length: 9 }, (_, i) => [12.08 + i * 0.23, 0.048, 14.24, 0, 0, 0, [0.075, 0.028, 0.28]]));
    puddle(12.55, 12.32, 0.44, 0.64, 0.013); puddle(13.48, 13.28, 0.36, 0.52, 0.013); puddle(13.05, 11.85, 0.3, 0.4, 0.013);
    for (const x of [11.95, 14.05]) {
      cyl(0.019, 0.019, 2.6, M.rustSteel, x, 0.52, 12.85, { rx: Math.PI / 2 });
      for (const z of [11.8, 13.9]) {
        cyl(0.043, 0.043, 0.11, M.rustSteel, x, 0.95, z, { rx: Math.PI / 2 });
        cyl(0.098, 0.11, 0.035, concDark, x, 0.02, z);
        for (const dx of [-0.055, 0.055]) ball(0.016, M.darkSteel, x + dx, 0.045, z);
      }
      ball(0.042, M.rustSteel, x, 0.95, 11.54); ball(0.042, M.rustSteel, x, 0.95, 14.16);
    }

    // ---- 垃圾箱/货板/油桶/杂物 ----
    inst(new THREE.BoxGeometry(1, 1, 1), concDark, [0, 1, 2, 3, 4].map(k => [8.42 + k * 0.39, 0.65, 13.87, 0, 0, 0, [0.075, 1.14, 0.05]]));   // 垃圾箱加强筋
    signPlate([['HAWKINS NATL LAB', 'bold 44px Arial'], ['NO PARKING', 'bold 40px Arial']], 1.3, 0.44, 9.2, 0.94, 13.885, { bg: '#2e4236', fg: '#d8dcc8', w: 640, h: 216 });
    for (const [x, z] of [[8.45, 12.95], [9.95, 12.95], [8.45, 13.65], [9.95, 13.65]])
      cyl(0.11, 0.11, 0.07, M.rubber, x, 0.11, z, { rz: Math.PI / 2 });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.34, metalness: 0.05, envMapIntensity: 1.1 });
    ball(0.35, bagMat, 7.82, 0.28, 13.98, { s: [1, 0.78, 1], cast: true });
    ball(0.3, bagMat, 10.64, 0.24, 13.74, { s: [1, 0.8, 1], cast: true });
    ball(0.26, bagMat, 8.15, 0.62, 13.9, { s: [1, 0.75, 1] });
    pb(0.74, 0.54, 0.035, new THREE.MeshStandardMaterial({ color: 0x9a7f58, roughness: 0.95 }), 10.88, 0.28, 12.82, { rx: -0.3, ry: 0.32 });
    pb(0.52, 0.38, 0.52, M.palletWood, 7.68, 0.19, 12.72, { ry: 0.42, cast: true });
    for (const [x, z] of [[20.6, 13.0], [21.3, 13.2], [20.9, 13.8]]) {
      ring(0.3, 0.017, M.rustSteel, x, 0.28, z, { rx: Math.PI / 2 });
      ring(0.3, 0.017, M.rustSteel, x, 0.64, z, { rx: Math.PI / 2 });
      cyl(0.27, 0.27, 0.032, M.rustSteel, x, 0.915, z);
    }
    cyl(0.29, 0.29, 0.9, new THREE.MeshStandardMaterial({ color: 0x7e8a84, map: M.rustSteel.map, roughness: 0.6, metalness: 0.35 }), 27.6, 0.3, 28.5, { rz: Math.PI / 2, ry: 0.42, cast: true });
    pb(0.3, 1.15, 0.045, M.palletWood, 10.5, 0.52, 29.72, { rx: -0.34, ry: 0.15 });
    pb(0.3, 1.0, 0.045, M.palletWood, 26.2, 0.46, 29.76, { rx: -0.3, ry: -0.2 });

    // ---- 探照灯杆：混凝土底座/配电箱/灯罩散热片/垂线 ----
    for (const [x, z, h] of [[6, 21, 7.5], [30, 21, 7.5], [22.2, 26.4, 6.2]]) {
      cyl(0.31, 0.38, 0.4, concDark, x, 0.2, z);
      pb(0.37, 0.54, 0.18, M.poleSteel, x + 0.21, 1.64, z);
      cyl(0.025, 0.025, 1.55, M.black, x + 0.21, 0.8, z);
      pb(0.76, 0.06, 0.56, M.poleSteel, x, h + 0.18, z - 0.2, { rx: 0.32 });

      plane(0.6, 1.5, outStain, x + 0.24, 2.6, z + 0.1, { ry: Math.PI / 2 });
    }
    inst(new THREE.BoxGeometry(1, 1, 1), M.darkSteel,
      [[6, 21, 7.5], [30, 21, 7.5], [22.2, 26.4, 6.2]].flatMap(([x, z, h]) => [-0.4, -0.2, 0].map(dz => [x, h + 0.1, z + dz, 0.32, 0, 0, [0.68, 0.032, 0.055]])));   // 灯头散热片
    cableTube([[6, 7.25, 21], [6, 5.7, 16.2], [6, 5.35, 11.55]]);
    cableTube([[30, 7.25, 21], [30, 5.7, 16.2], [30, 5.35, 11.55]]);
    cableTube([[22.2, 5.95, 26.4], [23.9, 4.7, 28.5], [25.6, 3.35, FENCE_Z]]);

    // ---- 围栏：立柱混凝土脚/刺铁丝倒刺/下张力线/警示牌/倒木树根树桩 ----
    {
      const feet = [];
      for (let x = -12; x <= 48; x += 3.2) feet.push([x, 0.1, FENCE_Z, 0, 0, 0, 1]);
      for (const x of GAP) feet.push([x, 0.1, FENCE_Z, 0, 0, 0, 1]);
      inst(new THREE.CylinderGeometry(0.16, 0.2, 0.2, 10), concDark, feet);
      const barbs = [];
      for (let k = 0; k < 3; k++) for (let x = -11.8; x < 48; x += 0.62)
        barbs.push([x + DR() * 0.2, 3.35 + k * 0.13, FENCE_Z + 0.25 + k * 0.08, DR() * TAU, DR() * TAU, DR() * TAU, 0.8 + DR() * 0.6]);
      inst(new THREE.BoxGeometry(0.09, 0.015, 0.015),
        new THREE.MeshStandardMaterial({ color: 0xc2c8c2, roughness: 0.38, metalness: 0.55 }), barbs);
    }
    cyl(0.009, 0.009, 60, M.rustSteel, 18, 0.52, FENCE_Z, { rz: Math.PI / 2 });
    signPlate([['RESTRICTED', 'bold 58px Arial'], ['KEEP OUT', 'bold 54px Arial']], 0.78, 0.5, 15.65, 1.85, FENCE_Z - 0.06, { ry: Math.PI, bg: '#8e1f18', fg: '#f2ead2', w: 512, h: 320 });
    signPlate([['RESTRICTED', 'bold 58px Arial'], ['KEEP OUT', 'bold 54px Arial']], 0.78, 0.5, 36.4, 1.85, FENCE_Z - 0.06, { ry: Math.PI, bg: '#8e1f18', fg: '#f2ead2', w: 512, h: 320 });
    cyl(0.15, 0.21, 2.7, M.bark, 14.7, 0.18, 32.4, { rz: Math.PI / 2, ry: 0.45, cast: true });
    cyl(0.045, 0.08, 0.95, M.bark, 14.15, 0.44, 32.05, { rz: 0.72, rx: 0.4 });
    cyl(0.16, 0.16, 0.035, new THREE.MeshStandardMaterial({ color: 0xb59a72, roughness: 0.9 }), 13.48, 0.18, 32.99, { rz: Math.PI / 2, ry: 0.45 });
    cyl(0.25, 0.32, 0.52, M.bark, 24.6, 0.24, 31.7, { cast: true });
    cyl(0.24, 0.24, 0.04, new THREE.MeshStandardMaterial({ color: 0xb59a72, roughness: 0.9 }), 24.6, 0.51, 31.7);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * TAU + 0.5;
      cyl(0.032, 0.095, 1.2, M.bark, 18.4 + Math.cos(a) * 0.52, 0.1, FENCE_Z + 1.05 + Math.sin(a) * 0.52, { rz: Math.PI / 2.15, ry: -a });
    }

    // ---- 地面贴花：泥泞必经路线 / 轮胎印 / 油渍 / 停车线 / 积水 ----
    const mudTex = ctex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(26,24,18,0)'); gr.addColorStop(0.24, 'rgba(26,24,18,.62)'); gr.addColorStop(0.76, 'rgba(26,24,18,.62)'); gr.addColorStop(1, 'rgba(26,24,18,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 130; i++) { const x = w * (0.18 + DR() * 0.64), y = DR() * h; g.fillStyle = `rgba(${14 + DR() * 26 | 0},${16 + DR() * 22 | 0},${12 + DR() * 16 | 0},${0.3 + DR() * 0.45})`; g.beginPath(); g.ellipse(x, y, 4 + DR() * 15, 3 + DR() * 9, DR() * TAU, 0, TAU); g.fill(); }
      for (let i = 0; i < 26; i++) { g.save(); g.translate(w * (0.3 + DR() * 0.4), DR() * h); g.rotate((DR() - 0.5) * 0.5); g.fillStyle = 'rgba(10,12,10,.62)'; g.beginPath(); g.ellipse(0, 0, 5, 11, 0, 0, TAU); g.fill(); g.restore(); }
      for (let i = 0; i < 300; i++) { const v = 56 + DR() * 52;   /* 修丑轮：泥路石子灰 */ g.fillStyle = `rgba(${v | 0},${v * 0.96 | 0},${v * 0.88 | 0},${0.3 + DR() * 0.4})`; g.fillRect(w * (0.16 + DR() * 0.68), DR() * h, 2.4, 2.4); }
    });
    mudTex.wrapS = mudTex.wrapT = THREE.RepeatWrapping;
    {
      const curve = new THREE.CatmullRomCurve3(route.map(p => V3(p[0], 0, p[1])));
      const pts = curve.getPoints(110), pos = [], uv = [], idx = [];
      let dist = 0;
      pts.forEach((p, i) => {
        const q = pts[Math.min(i + 1, pts.length - 1)], q0 = pts[Math.max(i - 1, 0)];
        const tx = q.x - q0.x, tz = q.z - q0.z, L = Math.hypot(tx, tz) || 1, nx = -tz / L, nz = tx / L;
        if (i) dist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        for (const s of [-0.78, 0.78]) {
          const x = p.x + nx * s, z = p.z + nz * s;
          pos.push(x, groundY(x, z) + 0.03, z); uv.push(s < 0 ? 0 : 1, dist / 2.4);
        }
        if (i) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, decalMat(mudTex));
      m.receiveShadow = true; m.renderOrder = 1; m.userData.prop = true; scene.add(m);
    }
    const trackTex = ctex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(10,11,12,0)'); gr.addColorStop(0.3, 'rgba(10,11,12,.58)'); gr.addColorStop(0.7, 'rgba(10,11,12,.58)'); gr.addColorStop(1, 'rgba(10,11,12,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(6,7,8,.75)'; g.lineWidth = 5;
      for (let x = 0; x < w; x += 26) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 13, h / 2); g.lineTo(x, h - 12); g.stroke(); }
    });
    trackTex.wrapS = trackTex.wrapT = THREE.RepeatWrapping; trackTex.repeat.set(18, 1);
    const trackMat = decalMat(trackTex);
    plane(74, 0.36, trackMat, 15, 0.033, 16.14, { rx: -Math.PI / 2, ro: 1 });
    plane(74, 0.36, trackMat, 15, 0.033, 17.86, { rx: -Math.PI / 2, ro: 1 });
    const oilMat = decalMat(ctex(192, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) { const x = w / 2 + (DR() - 0.5) * w * 0.55, y = h / 2 + (DR() - 0.5) * h * 0.55, r = 16 + DR() * 58, gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, `rgba(5,6,8,${0.55 + DR() * 0.35})`); gr.addColorStop(0.75, 'rgba(5,6,8,.34)'); gr.addColorStop(1, 'rgba(5,6,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
      g.strokeStyle = 'rgba(90,110,140,.20)'; g.lineWidth = 3; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.34, h * 0.3, 0.4, 0, TAU); g.stroke();
    }));
    for (const [x, z, w, d, y] of [[9.2, 14.8, 2.3, 1.35, 0.034], [20.9, 13.6, 1.7, 1.25, 0.016], [44, 17, 3.6, 2.3, 0.034],
      [6, 21.7, 1.3, 1.1, 0.016], [30, 21.7, 1.3, 1.1, 0.016], [13, 14.62, 1.9, 1.0, 0.034], [22.2, 27.1, 1.2, 1.0, 0.016], [27.6, 28.5, 1.5, 1.1, 0.016]])
      plane(w, d, oilMat, x, y, z, { rx: -Math.PI / 2, rz: DR() * TAU, ro: 1 });
    const lineMat = decalMat(ctex(64, 256, (g, w, h) => {
      g.fillStyle = 'rgba(216,214,198,.8)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) { g.clearRect(DR() * w, DR() * h, 3 + DR() * 6, 2 + DR() * 5); }
    }));
    for (const x of [24, 28, 32, 36, 40]) plane(0.13, 4.5, lineMat, x, 0.037, 17, { rx: -Math.PI / 2, ro: 1 });
    plane(66, 0.15, yellowWorn, 14, 0.017, 14.3, { rx: -Math.PI / 2, ro: 1 });
    plane(3.4, 0.85, decalMat(ctex(512, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(220,216,196,.62)'; g.font = 'bold 84px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SERVICE', w / 2, h / 2);
      for (let i = 0; i < 900; i++) g.clearRect(DR() * w, DR() * h, 4, 3);
    })), 19.5, 0.038, 17, { rx: -Math.PI / 2, rz: Math.PI, ro: 1 });
    puddle(9.5, 15.7, 1.15, 0.56, 0.032); puddle(19.2, 18.55, 1.45, 0.62, 0.032); puddle(26.5, 15.35, 0.95, 0.5, 0.032); puddle(36.5, 18.25, 1.25, 0.58, 0.032);
    puddle(5, 20.9, 1.05, 0.62); puddle(16.05, 27.5, 0.82, 0.56); puddle(21.6, 24.1, 1.12, 0.66); puddle(12.4, 22.6, 0.72, 0.46); puddle(24.8, 29.2, 0.9, 0.5);

    // ---- instanced 草簇 / 石子 / 落叶（沿围栏、楼基、路缘、必经路线两侧；不进路线、不加碰撞）----
    const grassTex = ctex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.lineCap = 'round';
      for (let i = 0; i < 120; i++) {
        const x = w / 2 + (DR() - 0.5) * w * 0.72, bend = (DR() - 0.5) * 44, top = 6 + DR() * 52;
        g.strokeStyle = `rgba(${24 + DR() * 26 | 0},${38 + DR() * 30 | 0},${20 + DR() * 18 | 0},.96)`;   // 修丑轮：深墨绿带枯黄（r 接近 g 的那批）
        g.lineWidth = 2.4 + DR() * 2.6;
        g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + bend * 0.3, h * 0.55, x + bend, top); g.stroke();
      }
      for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(96,84,50,${0.35 + DR() * 0.3})`;   /* 修丑轮：草穗暗枯黄 */ g.beginPath(); g.ellipse(DR() * w, 14 + DR() * 44, 2.4, 5.5, (DR() - 0.5) * 0.8, 0, TAU); g.fill(); }
    });
    const grassGeo = (() => {
      const a = new THREE.PlaneGeometry(0.52, 0.44); a.translate(0, 0.2, 0);
      const b = a.clone(); b.rotateY(Math.PI / 2);
      return mergeGeometries([a, b], false);
    })();
    const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 1 });
    const grassList = [];
    for (let i = 0; i < 3200 && grassList.length < 980; i++) {
      const r = DR(); let x, z;
      if (r < 0.3) { x = -11 + DR() * 58; z = 28.85 + DR() * 2.7; }
      else if (r < 0.48) { x = -16 + DR() * 62; z = 11.55 + DR() * 1.05; }
      else if (r < 0.62) { x = -18 + DR() * 68; z = DR() < 0.5 ? 14.0 + DR() * 0.42 : 19.58 + DR() * 0.55; }
      else if (r < 0.82) { x = DR() * 40; z = 20.1 + DR() * 8.5; }
      else { x = 2 + DR() * 38; z = 30.9 + DR() * 15; }
      if (!clearOf(x, z, 0.82)) continue;
      const s = 0.65 + DR() * 0.95;
      grassList.push([x, groundY(x, z) - 0.03, z, (DR() - 0.5) * 0.16, DR() * TAU, (DR() - 0.5) * 0.16,
        [s, s * (0.8 + DR() * 0.65), s], new THREE.Color(0.26 + DR() * 0.22, 0.33 + DR() * 0.24, 0.22 + DR() * 0.16)   /* 三轮：草实例色再压暗 */]);
    }
    inst(grassGeo, grassMat, grassList);
    const stoneList = [];
    for (let i = 0; i < 1600 && stoneList.length < 480; i++) {
      let x, z;
      if (DR() < 0.5) {
        const seg = (DR() * (route.length - 1)) | 0, t = DR();
        const [ax, az] = route[seg], [bx, bz] = route[seg + 1];
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, off = (0.68 + DR() * 1.25) * (DR() < 0.5 ? -1 : 1);
        x = ax + dx * t - dz / L * off; z = az + dz * t + dx / L * off;
        if (z > 14.45 && z < 19.55 && Math.abs(off) < 0.9) continue;
      } else if (DR() < 0.55) { x = -11 + DR() * 58; z = 29.0 + DR() * 2.2; }
      else { x = -14 + DR() * 60; z = DR() < 0.5 ? 12.0 + DR() * 2.1 : 19.7 + DR() * 6; }
      if (z < 11.55 || (Math.abs(x - 20) < 2 && z > 42.5) || (x > 11.4 && x < 14.6 && z < 14.7)) continue;
      const v = 0.09 + DR() * 0.13, s = 0.35 + DR() * 0.9;   // 三轮：石子再压暗收小（月光下蓝白纸屑根源）
      stoneList.push([x, groundY(x, z) + 0.012, z, DR() * TAU, DR() * TAU, DR() * TAU,
        [s, s * 0.55, s * (0.7 + DR() * 0.6)], new THREE.Color(v * 1.04, v, v * 0.9)]);   // 暖灰不偏蓝
    }
    inst(new THREE.DodecahedronGeometry(0.062, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), stoneList, { cast: false });
    const leafTex = ctex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        g.save(); g.translate(DR() * w, DR() * h); g.rotate(DR() * TAU);
        g.fillStyle = `rgba(${52 + DR() * 38 | 0},${36 + DR() * 24 | 0},${20 + DR() * 14 | 0},${0.6 + DR() * 0.25})`;   // 修丑轮：暗褐/暗赭
        g.beginPath(); g.ellipse(0, 0, 3 + DR() * 4.5, 1.6 + DR() * 2.4, 0, 0, TAU);   /* 修丑轮：叶形小片 */ g.fill(); g.restore();
      }
    });
    const leafList = [];
    for (let i = 0; i < 1400 && leafList.length < 360; i++) {
      const r = DR(); let x, z;
      if (r < 0.42) { x = -11 + DR() * 58; z = 28.9 + DR() * 2.8; }
      else if (r < 0.66) { x = -14 + DR() * 58; z = 11.6 + DR() * 2.4; }
      else { x = 2 + DR() * 38; z = 30.9 + DR() * 14; }
      if (!clearOf(x, z, 0.55)) continue;
      const s = 0.5 + DR() * 0.8, v = 0.24 + DR() * 0.22;   // 三轮：落叶再小再暗
      leafList.push([x, groundY(x, z) + 0.02, z, 0, DR() * TAU, 0, s, new THREE.Color(v, v * 0.9, v * 0.78)]);
    }
    inst(new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 1 }), leafList);
    // 四轮B：林下灌木团（多瓣位移叶簇+alpha叶纹理+顶点色顶亮底暗，instanced 1 draw call）——不再是 pale 石头
    const shrubList = [];
    for (let i = 0; i < 900 && shrubList.length < 240; i++) {
      const r = DR(); let x, z;
      if (r < 0.45) { x = -12 + DR() * 60; z = 28.6 + DR() * 3.4; }
      else if (r < 0.8) { x = 0 + DR() * 42; z = 31 + DR() * 15; }
      else { x = -14 + DR() * 62; z = 20 + DR() * 8; }
      if (!clearOf(x, z, 1.15)) continue;
      const sc = 0.35 + DR() * 0.75;
      shrubList.push([x, groundY(x, z) + sc * 0.2, z, (DR() - 0.5) * 0.4, DR() * TAU, (DR() - 0.5) * 0.4,
        [sc * (1.1 + DR() * 0.7), sc * 0.85, sc], new THREE.Color(0.55 + DR() * 0.4, 0.72 + DR() * 0.45, 0.5 + DR() * 0.32)]);
    }
    inst(canopyPuffGeometry(0, 0, 0, 0.55, 0.36, 0.55, { lobes: 9, detail: 0, seed: 41 }),
      canopyGrade(new THREE.MeshStandardMaterial({ map: leafClusterTexture(), alphaTest: 0.3, side: THREE.DoubleSide, vertexColors: true, roughness: 0.97 }), { grad: 0.55, y0: -0.36, y1: 0.36 }), shrubList, { cast: false });
  }

  // ---- 雨：全在显卡里循环（顶点着色器按时间下落、绕着摄像机取模，CPU 每帧零开销）。
  //   每根雨丝被附近的灯照亮，逆着灯看时最亮（前向散射）→ 车灯、壁灯下面一片发亮的雨帘
  const RAIN_N = 9500;   // 二轮：雨丝加密
  const rainG = new THREE.BufferGeometry();
  const rp = new Float32Array(RAIN_N * 6), rEnd = new Float32Array(RAIN_N * 2), rv = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++) { const x = rnd(), y = rnd(), z = rnd(), s = 8.5 + rnd() * 3.5; rp.set([x, y, z, x, y, z], i * 6); rEnd[i * 2 + 1] = 1; rv[i * 2] = rv[i * 2 + 1] = s; }
  rainG.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  rainG.setAttribute('aEnd', new THREE.BufferAttribute(rEnd, 1));
  rainG.setAttribute('aSpd', new THREE.BufferAttribute(rv, 1));
  const rainU = { uCam: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3(0.009, 0.012, 0.019) }, uK: { value: 1 } };   // 四轮B：环境雨丝收暗偏蓝灰
  const rain = new THREE.LineSegments(rainG, new THREE.ShaderMaterial({
    uniforms: { ...WL, ...rainU },
    vertexShader: /* glsl */`attribute float aEnd; attribute float aSpd;
      uniform vec3 uCam, uAmb; uniform float uWT, uK; uniform vec4 uWL[8]; uniform vec3 uWC[8]; uniform vec4 uWD[8];
      varying vec3 vC;
      void main(){
        const vec3 B = vec3(26., 15., 26.);
        vec3 p;
        p.x = uCam.x + (fract(position.x - uCam.x / B.x) - 0.5) * B.x;
        p.z = uCam.z + (fract(position.z - uCam.z / B.z) - 0.5) * B.z;
        p.y = uCam.y - 5. + fract(position.y - uWT * aSpd / B.y) * B.y;
        float rv2 = fract(sin(dot(position.xz, vec2(127.1, 311.7))) * 43758.5453);   // 四轮B：逐滴亮度/长度参差，不再均匀白条阵
        vec3 vel = normalize(vec3(1.35, -aSpd, 0.5));   // 二轮：风斜加大
        p -= vel * aEnd * (0.009 * aSpd * (0.7 + 0.55 * rv2));   // 四轮B：雨丝再短一截且长短不一
        vec3 view = normalize(p - uCam);
        vec3 c = uAmb;
        for (int i = 0; i < 8; i++) {
          vec4 L = uWL[i]; if (L.w <= 0.) continue;
          vec3 dl = L.xyz - p; float d2 = dot(dl, dl); vec3 ld = dl * inversesqrt(d2);
          float fw = pow(max(dot(view, ld), 0.), 5.5);   // 四轮B：前向散射收窄，逆光只剩灯芯附近亮
          float sp = uWD[i].w > 0. ? smoothstep(uWD[i].w, uWD[i].w + 0.06, dot(-ld, uWD[i].xyz)) : 1.;
          c += uWC[i] * (L.w * sp * (0.07 + 0.72 * fw) / (1. + d2 * 0.45));   // 四轮B：逆光增益砍半、衰减加快
        }
        float dc = distance(p, uCam);
        float a = smoothstep(0.45, 1.5, dc) * (1. - smoothstep(8., 13., dc)) * mix(1., 0.05, aEnd);   // 四轮B：近层更淡、远层早退，头亮尾淡
        if (p.z < 11.45 || (abs(p.x - 20.) < 1.25 && p.z > 48.3 && p.z < 58.6 && p.y < -2.)) a = 0.;
        c *= 0.5 + 0.75 * rv2;
        c = c / (1. + dot(c, vec3(0.333)) * 1.5);   // 四轮B：软上限，叠再多也不冲成纯白条
        vC = c * vec3(0.82, 0.9, 1.02) * a * uK;   // 四轮B：整体偏冷蓝灰
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  rain.frustumCulled = false; rain.renderOrder = 6; rain.userData.dyn = true; scene.add(rain);
  // 落地的水花（小白点，一闪即逝）
  const SPL_N = 420,   /* 二轮：溅起加密 */ splG = new THREE.BufferGeometry(), sp = new Float32Array(SPL_N * 3), sl = new Float32Array(SPL_N);
  splG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  for (let i = 0; i < SPL_N; i++) sp[i * 3 + 1] = -99;
  const splashTex = (() => { const c = canvas(64), g = c.getContext('2d'); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 5; g.beginPath(); g.ellipse(32, 36, 24, 11, 0, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; g.beginPath(); g.ellipse(32, 36, 13, 6, 0, 0, TAU); g.stroke(); g.fillStyle = 'rgba(255,255,255,.9)'; for (const [x, y] of [[18, 20], [32, 13], [46, 20], [25, 16], [40, 15]]) { g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill(); } return new THREE.CanvasTexture(c); })();
  const splash = new THREE.Points(splG, new THREE.PointsMaterial({ map: splashTex, color: 0x8fa4b4, size: 0.075, transparent: true, opacity: 0.42, depthWrite: false }));   // 三轮：溅起压暗缩小，不再蓝白纸屑
  splash.frustumCulled = false; scene.add(splash);
  // 室内浮尘（灯下慢慢飘）
  const DUST_N = 240,   /* 二轮：尘埃减量（别像下雪） */ dG = new THREE.BufferGeometry(), dp = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) dp.set([(rnd() - 0.5) * 6, 0.3 + rnd() * 2.6, (rnd() - 0.5) * 5], i * 3);
  dG.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dustTex = (() => { const c = canvas(32), g = c.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const dust = new THREE.Points(dG, new THREE.PointsMaterial({ map: dustTex, color: 0x9aa294, size: 0.0065, transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending }));   // 二轮：更小更淡更少
  scene.add(dust);
  // 探照灯 / 车灯的体积光锥（加色、菲涅尔边缘淡出）
  //   雾里的光柱：沿轴从灯口往外衰减；慢慢翻滚的雾气噪声；镜头钻进光锥里时淡掉（不糊一屏）
  const coneMat = (color, a) => new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: a }, uT: WL.uWT },
    vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vZ; void main(){ vY = uv.y; vec4 mv = modelViewMatrix*vec4(position,1.); vW = (modelMatrix*vec4(position,1.)).xyz; vZ = -mv.z; vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uA, uT; varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vW; varying float vZ;
      void main(){ float f = pow(abs(dot(vN,vV)), 2.6);
        float n = 0.55 + 0.45 * sin(vW.x * 1.3 + uT * 0.7 + sin(vW.z * 0.8 - uT * 0.4) * 2.) * sin(vW.y * 1.9 - uT * 1.1) * sin(vW.z * 1.1 + uT * 0.5);
        float near = smoothstep(1.2, 6.0, vZ);
        gl_FragColor = vec4(uColor * uA * f * pow(vY, 2.2) * n * near, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const cones = [];
  const cone = (pos, dir, len, rad, color, a) => {
    const g = new THREE.ConeGeometry(rad, len, 24, 1, true); g.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, coneMat(color, a)); m.position.copy(pos);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    m.renderOrder = 5; scene.add(m); cones.push(m); return m;
  };
  for (const p of poles) cone(p.pos, p.aim ? p.aim.clone().sub(p.pos) : new THREE.Vector3(0, -1, -0.35), 8.5, 3.4, 0xffc890, 0.05);
  cone(shedLamp, new THREE.Vector3(0.05, -1, 0.1), 5, 2.0, 0xffcf90, 0.05);
  for (const w of wallPacks) cone(w.pos.clone().setY(2.9), new THREE.Vector3(0, -1, 0.55), 3.4, 2.1, 0xffb070, 0.06);
  const vanCones = [cone(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 20, 3.4, 0xfff0d8, 0.07), cone(new THREE.Vector3(), new THREE.Vector3(0, 0, 1), 20, 3.4, 0xfff0d8, 0.07)];
  vanCones.forEach(c => { c.visible = false; c.geometry.rotateX(0); });

  // ---- 树坡（复用野外的树模型，实例化）
  const loader = new GLTFLoader();
  const treeLod = { sets: [], last: new THREE.Vector3(1e9, 0, 0), R: 17 };
  // 每帧调用：镜头走出 1 m 才重新分一次“近处整棵 / 远处替身”
  function updateTrees(cam, force) {
    swayTick();   // batch2：风摆时间（每帧都调，LOD 下面 1 m 才重分）
    if (!treeLod.sets.length) return;
    if (!force && Math.hypot(cam.x - treeLod.last.x, cam.z - treeLod.last.z) < 1.0) return;
    treeLod.last.copy(cam);
    const R2 = treeLod.R * treeLod.R;
    for (const s of treeLod.sets) {
      let nf = 0, ni = 0;
      for (let i = 0; i < s.spots.length; i++) {
        const dx = s.spots[i][0] - cam.x, dz = s.spots[i][1] - cam.z;
        if (dx * dx + dz * dz < R2) { for (const m of s.full) m.setMatrixAt(nf, s.mats[i]); nf++; }
        else s.imp.setMatrixAt(ni++, s.mats[i]);
      }
      for (const m of s.full) { m.count = nf; m.visible = nf > 0; m.instanceMatrix.needsUpdate = true; if (nf) m.computeBoundingSphere(); }
      s.imp.count = ni; s.imp.visible = ni > 0; s.imp.instanceMatrix.needsUpdate = true; if (ni) s.imp.computeBoundingSphere();
    }
  }
  const treeFiles = ['elm_medium', 'oak_medium', 'oak_young', 'shrub_bush'];
  S.ready = Promise.all(treeFiles.map(f => loader.loadAsync(`./assets/trees/${f}.glb`).then(g => [f, g]).catch(() => [f, null]))).then(list => {
    const spots = { elm_medium: [], oak_medium: [], oak_young: [], shrub_bush: [] };
    for (let i = 0; i < 130; i++) {
      const x = -14 + rnd() * 62, z = 31.5 + rnd() * 16;
      if (Math.abs(x - 18) < 2.6 && z < 34) continue;                     // 网片外留出落脚
      if (Math.abs(x - (18 + (z - 31) / 17 * 2)) < 2.4) continue;          // 从网片到涵洞的下坡路留空
      if (Math.abs(x - CUL.x) < 4 && z > 41) continue;                    // 涵洞口
      const k = rnd(); const f = k < 0.4 ? 'elm_medium' : k < 0.65 ? 'oak_medium' : k < 0.85 ? 'oak_young' : 'shrub_bush';
      // 00H 伏击：她站在半坡（20, 36）往公路看，车停在 x 13–28。坡下这片扇形里只留矮灌木，高树会把车整个挡住
      if (f !== 'shrub_bush' && z > 35 && Math.abs(x - 20) < 3 + (z - 35) * 0.95) { rnd(); rnd(); continue; }
      spots[f].push([x, z, rnd() * TAU, f === 'shrub_bush' ? 0.8 + rnd() : f === 'oak_young' ? 6 + rnd() * 5 : 9 + rnd() * 9]);
    }
    // 围栏内侧也有几棵，挡住远景
    for (let i = 0; i < 16; i++) { let x = -20 + rnd() * 70; if (Math.abs(x - 18) < 3.2) x += x < 18 ? -3.2 : 3.2; if (Math.abs(x - 13) < 2.6) x += 3; spots.oak_medium.push([x, 24.5 + rnd() * 4, rnd() * TAU, 11 + rnd() * 8]); }   // 留出走向网片的路
    // 外围远景林：一圈雾里的树剪影（离镜头远的自动换替身面片，很便宜），把服务区和树坡围在林子中间
    { let sd = 9173; const r2 = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 1100; i++) {
        const x = -110 + r2() * 260, z = 12 + r2() * 150;
        if (x > -18 && x < 52 && z < 49) continue;              // 原有场地、围栏、树坡
        if (z > 45 && z < 59 && x > -45 && x < 85) continue;    // 公路路堤和沟（路的两头被林子挡住）
        if (z < 24 && x > -32 && x < 62) continue;              // 楼前服务车道
        if (Math.hypot(x - 18, z - 30) > 125) continue;
        const k = r2(); const f = k < 0.42 ? 'elm_medium' : k < 0.72 ? 'oak_medium' : k < 0.88 ? 'oak_young' : 'shrub_bush';
        spots[f].push([x, z, r2() * TAU, f === 'shrub_bush' ? 0.8 + r2() : f === 'oak_young' ? 6 + r2() * 5 : 9 + r2() * 9]);
      } }
    const dummy = new THREE.Object3D();
    // 树的 LOD：镜头 R 米内的树画完整模型（并投影），外面的树换成两片交叉的“替身”面片（启动时从模型正面拍一张）。
    //   一棵松树几千个面、146 棵 ≈ 70 万面 + 阴影图里再画一遍，是 MX250 上室外掉帧的主因；夜里远处的树本来就只剩剪影。
    for (const [f, gltf] of list) {
      if (!gltf || !spots[f].length) continue;
      gltf.scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(gltf.scene), mh = Math.max(0.01, bb.max.y - bb.min.y);
      const n = spots[f].length;
      const mats = spots[f].map(([x, z, r, h], i) => {
        dummy.position.set(x, groundY(x, z) - 0.05, z); dummy.rotation.set(0, r, 0);
        const w = h * (0.9 + ((i * 37) % 10) / 50); dummy.scale.set(w, h, w); dummy.updateMatrix(); return dummy.matrix.clone();
      });
      const full = [];
      let leafBox = null, trunkC = [0, 0];
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const mat = o.material.clone();
        if (mat.alphaTest > 0) {   // 四轮B：叶卡分级（顶亮底暗/内暗外亮/色斑/碎边）治卡片感，底色乘略抬给分级留余量
          mat.alphaTest = 0.36; mat.color.multiply(new THREE.Color(0.56, 0.66, 0.56)); mat.roughness = 0.95;
          if (mat.emissive) { mat.emissive.setHex(0x060d08); mat.emissiveIntensity = 0.3; if (mat.map) mat.emissiveMap = mat.map; }
          canopyGrade(mat);
        } else { mat.color.multiply(new THREE.Color(0.62, 0.55, 0.48)); mat.roughness = 0.96; barkGrade(mat); }   // 四轮B：树干裂纹+基部青苔
        addSway(mat, { flutter: mat.alphaTest > 0 ? 0.0015 : 0 });   // batch2：树干 + 树叶同一套主摆，叶片再细抖
        const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
        geo.translate(0, -bb.min.y, 0); geo.scale(1 / mh, 1 / mh, 1 / mh);
        geo.computeBoundingBox();
        if (mat.alphaTest > 0) leafBox = geo.boundingBox.clone();
        else trunkC = [(geo.boundingBox.min.x + geo.boundingBox.max.x) / 2, (geo.boundingBox.min.z + geo.boundingBox.max.z) / 2];
        const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.visible = false;
        { const cc = new THREE.Color(); for (let i2 = 0; i2 < n; i2++) { const v = 0.82 + ((i2 * 53) % 17) / 17 * 0.36; cc.setRGB(v * 0.96, v, v * 0.94); im.setColorAt(i2, cc); } if (im.instanceColor) im.instanceColor.needsUpdate = true; }   // 三轮：逐棵色差，林子不再一排复制
        im.castShadow = true; im.receiveShadow = true; im.userData.tree = true;
        scene.add(im); full.push(im);
      });
      // 四轮B：冠层体积团 + 枝干骨架（只进 full 组，17 m 内才画；各 1 个 instanced draw/树种，不投影）
      if (leafBox) {
        const lc = leafBox.getCenter(new THREE.Vector3()), ls = leafBox.getSize(new THREE.Vector3());
        const puffMat = canopyGrade(new THREE.MeshStandardMaterial({ map: leafClusterTexture(), alphaTest: 0.3, side: THREE.DoubleSide, vertexColors: true, roughness: 0.97, color: new THREE.Color(0.62, 0.72, 0.62), emissive: 0x040a05, emissiveIntensity: 0.35, emissiveMap: leafClusterTexture() }), { grad: 0.7, y0: leafBox.min.y, y1: leafBox.max.y });
        addSway(puffMat, { flutter: 0.0012 });
        const puff = new THREE.InstancedMesh(
          canopyPuffGeometry(lc.x, lc.y, lc.z, ls.x * 0.42, ls.y * 0.42, ls.z * 0.42, { lobes: 9, detail: 1, seed: f.length * 3 + 1 }),
          puffMat, n);
        puff.count = 0; puff.visible = false; puff.castShadow = false; puff.receiveShadow = true; puff.userData.tree = true; puff.userData.noCam = true;   // 叶卡已挡镜头，体积团不重复进相机射线（instanced raycast 贵）
        { const cc = new THREE.Color(); for (let i2 = 0; i2 < n; i2++) { const v = 0.8 + ((i2 * 41) % 13) / 13 * 0.4; cc.setRGB(v * 0.95, v, v * 0.92); puff.setColorAt(i2, cc); } if (puff.instanceColor) puff.instanceColor.needsUpdate = true; }
        scene.add(puff); full.push(puff);
        if (f !== 'shrub_bush') {
          const brMat = M.bark.clone(); brMat.color.multiply(new THREE.Color(0.8, 0.74, 0.68)); barkGrade(brMat); addSway(brMat);
          const br = new THREE.InstancedMesh(branchSkeletonGeometry(trunkC[0], trunkC[1], Math.min(0.92, lc.y + ls.y * 0.3), Math.max(ls.x, ls.z) * 0.5, f.length), brMat, n);
          br.count = 0; br.visible = false; br.castShadow = false; br.receiveShadow = true; br.userData.tree = true; br.userData.noCam = true;
          scene.add(br); full.push(br);
        }
      }
      // 替身：正交相机从正面拍一张反照率（透明底），贴到十字交叉的面片上
      const Wd = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)) / mh;
      const tw = 256, th = Math.min(512, Math.max(128, Math.round(tw / (2 * Wd))));
      const rt = new THREE.WebGLRenderTarget(tw, th, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      {
        const sc = new THREE.Scene(), g = new THREE.Group(), root = gltf.scene.clone(true);
        root.traverse(o => { if (o.isMesh) { const m = o.material; o.material = new THREE.MeshBasicMaterial({ map: m.map || null, color: m.color.clone().multiply(new THREE.Color(0.72, 0.8, 0.74))   /* 修丑轮：替身源头收回 */, alphaTest: m.alphaTest > 0 ? 0.4 : 0, side: THREE.DoubleSide }); } });   // 二轮：替身贴图源头提亮
        root.position.y = -bb.min.y; g.add(root); g.scale.setScalar(1 / mh); sc.add(g);
        const cam = new THREE.OrthographicCamera(-Wd, Wd, 1, 0, 0.1, 20); cam.position.set(0, 0, 8);
        const prevT = renderer.getRenderTarget(), prevC = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam);
        renderer.setRenderTarget(prevT); renderer.setClearColor(prevC, prevA);
        root.traverse(o => { if (o.isMesh) o.material.dispose(); });
      }
      const pa = new THREE.PlaneGeometry(2 * Wd, 1); pa.translate(0, 0.5, 0);
      const pb = pa.clone().rotateY(Math.PI / 2);
      const pc = pa.clone().rotateY(Math.PI / 4); pc.scale(0.92, 0.97, 1);
      const pd = pa.clone().rotateY(-Math.PI / 4); pd.scale(0.88, 0.94, 1);   // 四轮B：替身四片交叉（0/45/90/135°）+ 逐片缩放差，斜看不再纸片
      const ig = mergeGeometries([pa, pb, pc, pd], false);
      const nr = ig.attributes.normal; for (let i = 0; i < nr.count; i++) { const v = new THREE.Vector3(nr.getX(i) * 0.35, 0.9, nr.getZ(i) * 0.35).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
      const imat = canopyGrade(new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.95, color: new THREE.Color(0.5, 0.6, 0.52), emissive: 0x050b07, emissiveIntensity: 0.3, emissiveMap: rt.texture }), { grad: 0.85 });   // 四轮B：替身同叶卡分级，远近切换色差减小
      addSway(imat);   // batch2：远处替身面片也跟着摆（不抖）
      const imp = new THREE.InstancedMesh(ig, imat, n); imp.count = 0; imp.castShadow = false; imp.receiveShadow = true; imp.userData.tree = true;
      { const cc = new THREE.Color(); for (let i2 = 0; i2 < n; i2++) { const v = 0.78 + ((i2 * 53) % 17) / 17 * 0.44; cc.setRGB(v * 0.95, v, v * 0.93); imp.setColorAt(i2, cc); } if (imp.instanceColor) imp.instanceColor.needsUpdate = true; }   // 四轮B：替身逐棵色差（此前远林一排复制）
      imp.userData.dispose = () => rt.dispose();
      scene.add(imp);
      treeLod.sets.push({ spots: spots[f], mats, full, imp });
      if (f !== 'shrub_bush') for (const [x, z] of spots[f]) S.solids.push([x - 0.3, z - 0.3, x + 0.3, z + 0.3]);
    }
    treeLod.last.set(1e9, 0, 0);
    onProgress && onProgress('trees');
  });

  // ---- 灯光“灯组”：数量固定，跟着摄像机挑最近的灯具（数量不变就不会重新编译着色器）
  // 阴角：墙段端点落在另一段（不平行的）墙上 → 一个墙角，喂给墙面 AO
  { const segs = S.wallSegs || [], out = [];
    for (const a of segs) for (const [px, pz] of [[a[0], a[1]], [a[2], a[3]]]) for (const b of segs) {
      if (a === b) continue;
      const bx = b[2] - b[0], bz = b[3] - b[1], L2 = bx * bx + bz * bz, ax = a[2] - a[0], az = a[3] - a[1];
      if (!L2 || Math.abs(ax * bz - az * bx) / Math.sqrt(L2 * (ax * ax + az * az)) < 0.5) continue;
      const t = Math.max(0, Math.min(1, ((px - b[0]) * bx + (pz - b[1]) * bz) / L2));
      if (Math.hypot(b[0] + bx * t - px, b[1] + bz * t - pz) > 0.06) continue;
      if (!out.some(([x, z]) => Math.hypot(x - px, z - pz) < 0.1)) out.push([px, pz]);
    }
    out.sort((p, q) => Math.hypot(p[0], p[1] + 1.5) - Math.hypot(q[0], q[1] + 1.5));   // 试验室 / 控制室优先
    if (S.aoC) out.slice(0, S.aoC.value.length).forEach(([x, z], i) => S.aoC.value[i].set(x, z));
  }
  const hemi = new THREE.HemisphereLight(0xb8c4c8, 0x24231d, 0.25); scene.add(hemi);
  const points = [];
  for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0xe3efe6, 0, 9, 2); scene.add(p); points.push(p); }
  const keySpot = new THREE.SpotLight(0xe8f0ea, 0, 14, 0.9, 0.55, 1.6);
  keySpot.castShadow = true; keySpot.shadow.mapSize.set(2048, 2048); keySpot.shadow.bias = -0.0004; keySpot.shadow.normalBias = 0.02;
  scene.add(keySpot, keySpot.target);
  const vanL = new THREE.SpotLight(0xfff1d6, 0, 38, 0.42, 0.45, 1.3), vanR = new THREE.SpotLight(0xfff1d6, 0, 38, 0.42, 0.45, 1.3);
  scene.add(vanL, vanL.target, vanR, vanR.target);
  const moon = new THREE.DirectionalLight(0x8fa8e0, 0); moon.position.copy(moonDir).multiplyScalar(60); scene.add(moon, moon.target);
  const fill = new THREE.PointLight(0xc8d4e0, 0, 4.5, 2); scene.add(fill);

  // 小道具 = 不进光照贴图（合批，吃实时灯）；它们挂在这些组下面
  for (const o of [eegCart, consoleG, ...scene.children.filter(c => c.userData.cab)]) o.userData.prop = true;
  for (const c of S.cables || []) c.userData.prop = true;
  // 会动 / 运行时会改材质的东西：不进烘焙，继续吃实时灯
  for (const o of [doorPivot, slider, cup, chair, cart, laundry, mDoorPivot, flapPivot, van, ...papers, ...reels, ...reelsWall]) o.userData.dyn = true;
  for (const f of S.fixtures) if (f.lens) f.lens.userData.dyn = true;

  const handles = {
    scene, solids: S.solids, fixtures: S.fixtures, groundY: walkY, terrainY: groundY,
    glass, redSweep, testDoor: doorPivot, doorSolid, table, slider, whiteLine, stopper, cup, water, papers, chair,
    clock, reels, reelsWall, leds, screens, eeg, crt, camLed,
    cart, bar, laundry, alcove: [8.6, 2.0, 9.8, 2.95],
    mDoor: mDoorPivot, strutPivot, strut, strutTip, slotPos, SLOT_ANGLE,
    flapPivot, flap, flapSolid, rag, root, fenceZ: FENCE_Z, gap: GAP,
    van, vanCones, vents, culvert: CUL, shedLamp, poles, wallPacks,
    rain, rainU, wetU: WL, sky, moonDir, updateTrees, treeLod, splash, splashLife: sl, dust,
    lights: { hemi, points, keySpot, vanL, vanR, moon, fill }, cones,
    M, ready: Promise.all([S.ready, vanSwap]).then(r => r[0]), envIn: S.envIn, envOut: S.envOut,
  };
  return handles;
}

// bugfix1：把一辆程序化白车（或它的克隆）换成真模型 van-1983_30k。
//   GLB 实测：单网格，长 0.981 沿 X，车头 +X（x>0.30 车顶降到引擎盖高度、后视镜在 x≈+0.30），底 y=0，x/z 居中；轮子落地点 x≈-0.27 / +0.29、轮距 z ±0.19
//   → 缩放 5.0/0.98 = 5.10（长 5.0 m ≈ 现车 5.04 m；车身宽 2.19 m、高 2.42 m），rotation.y = -π/2 让车头朝 +Z（与 buildVan 一致）
//   轮子烘在单网格里转不了：vanWheel pivot 保留（名字、绕本地 x 转的语义不变，挪到真模型轮心 z +1.48 / -1.38、x ±0.86），程序化轮胎藏掉
//   车灯片（vanHead / vanTail）挪到真车头 / 车尾表面、改成叠加发光（灭时透明）；lightM / tailM 接口不变
const VAN83_S = 5.0 / 0.98;
function swapVan83(root, src) {
  const old = root.getObjectByName('vanBodyProc'); if (!old || old.parent !== root) return;
  let cast = false; old.traverse(o => { if (o.isMesh && o.castShadow) cast = true; });
  root.remove(old);
  const car = src.clone(true); car.name = 'vanBodyGlb'; car.scale.setScalar(VAN83_S); car.rotation.y = -Math.PI / 2;
  car.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) if (m && m.isMeshStandardMaterial) { m.roughness = Math.min(m.roughness, 0.42); m.envMapIntensity = 1.15; }   // 三轮：湿车漆接环境光，不再哑光方盒
  } });
  root.add(car);
  const ZF = 0.4911 * VAN83_S + 0.01, ZR = -0.4903 * VAN83_S - 0.01;
  for (const o of root.children) {
    if (o.name === 'vanWheel') { o.position.set(Math.sign(o.position.x) * 0.86, 0.37, o.position.z > 0 ? 1.48 : -1.38); for (const c of o.children) c.visible = false; }
    else if (o.name === 'vanHead' || o.name === 'vanTail') {
      const hd = o.name === 'vanHead';
      o.position.set(Math.sign(o.position.x) * (hd ? 0.72 : 0.86), hd ? 0.86 : 0.95, hd ? ZF : ZR);
      const m = o.material; m.color.setHex(0); m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.needsUpdate = true;
      o.renderOrder = 3; o.castShadow = false;
    }
  }
  if (root.userData && root.userData.front) root.userData.front.set(0, 0.86, ZF + 0.03);
}

// 1980 年代的福特 Econoline 式白色厢式货车：车身 / 前脸 / 车窗 / 轮子 / 车灯
function buildVan(M) {
  const van = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.28, metalness: 0.25, envMapIntensity: 1.3 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.05, metalness: 0.5, envMapIntensity: 2 });
  const body = new THREE.Group(); body.name = 'vanBodyProc'; van.add(body);   // bugfix1：程序化车身单独一组，真模型到了整组换掉
  const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; body.add(o); return o; };
  add(roundedBox(2.0, 1.75, 3.6, 0.07), paint, 0, 1.35, -0.6);                 // 车厢（倒角 7 cm，不再是直角盒子）
  add(roundedBox(2.0, 1.1, 1.5, 0.06), paint, 0, 1.0, 1.85);                   // 车头
  const hood = add(new THREE.BoxGeometry(1.98, 0.6, 1.0), paint, 0, 1.75, 1.6); hood.rotation.x = -0.5;
  add(new THREE.BoxGeometry(1.9, 0.55, 0.05), glassM, 0, 1.85, 2.08).rotation.x = -0.5;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.5, 0.8), glassM, s * 1.01, 1.8, 1.3);
  add(new THREE.BoxGeometry(2.04, 0.22, 0.15), M.steel, 0, 0.55, 2.62);           // 保险杠
  add(new THREE.BoxGeometry(1.3, 0.35, 0.05), M.darkSteel, 0, 1.0, 2.61);         // 格栅
  const lightM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xfff2d0, emissiveIntensity: 0 });
  const tailM = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1a0a, emissiveIntensity: 0 });
  const heads = [-0.72, 0.72].map(x => { const o = add(new THREE.CircleGeometry(0.11, 16), lightM, x, 1.02, 2.625); o.name = 'vanHead'; van.add(o); return o; });
  for (const x of [-0.85, 0.85]) { const o = add(new THREE.BoxGeometry(0.15, 0.3, 0.04), tailM, x, 1.0, -2.42); o.name = 'vanTail'; van.add(o); }
  // batch2：每个轮子是一个绕车轴（本地 x）转的 pivot（名字 vanWheel，克隆的伏击车也按名字找得到）；轮胎 / 轮毂盖 / 轮毂螺母都挂在它下面
  const wheels = [];
  for (const [x, z] of [[-0.95, 1.6], [0.95, 1.6], [-0.95, -1.5], [0.95, -1.5]]) {
    const piv = new THREE.Group(); piv.name = 'vanWheel'; piv.position.set(x, 0.38, z); van.add(piv); wheels.push(piv);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 18), M.rubber); w.rotation.z = Math.PI / 2; w.castShadow = true; w.receiveShadow = true; piv.add(w);
  }
  // 序章 r1（未截图验证）：底盘暗块、腰线饰条、后门缝 + 把手、后视镜、轮毂盖 —— 都是货车自己的子物体（van 是 dyn，不进烘焙）
  add(new THREE.BoxGeometry(1.7, 0.18, 4.4), M.rubber, 0, 0.42, 0.1).castShadow = false;
  add(new THREE.BoxGeometry(2.03, 0.05, 5.0), M.darkSteel, 0, 0.95, 0.1);
  add(new THREE.BoxGeometry(0.012, 1.5, 0.01), M.darkSteel, 0, 1.35, -2.405).castShadow = false;
  for (const x of [-0.12, 0.12]) add(new THREE.BoxGeometry(0.12, 0.03, 0.03), M.steel, x, 1.25, -2.415).castShadow = false;
  for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.12, 0.025, 0.025), M.steel, sx * 1.05, 1.78, 1.75); add(new THREE.BoxGeometry(0.04, 0.22, 0.14), M.rubber, sx * 1.12, 1.82, 1.75); }
  wheels.forEach((piv, i) => {
    const sx = Math.sign(piv.position.x);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 18), M.steel); h.position.x = sx * 0.135; h.rotation.z = Math.PI / 2; h.receiveShadow = true; piv.add(h);
    // batch2：5 颗轮毂螺母（深色）——光溜溜的圆柱转起来看不出来，有了螺母才读得出轮子在滚
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + i; const n = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, 0.035), M.darkSteel); n.position.set(sx * 0.15, Math.sin(a) * 0.1, Math.cos(a) * 0.1); n.rotation.x = a; piv.add(n); }
  });
  van.userData = { lightM, tailM, heads, wheels, front: new THREE.Vector3(0, 1.02, 2.65) };
  return van;
}
