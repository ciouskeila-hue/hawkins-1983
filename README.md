# Hawkins — a Stranger Things fan game in the browser
# 霍金斯 — 浏览器里的怪奇物语同人游戏

A free, non-commercial fan game inspired by *Stranger Things* Season 1, built with **Three.js + Rapier physics**. It runs entirely in the browser — no download, no install. Explore 1983 Hawkins in third person: the Wheeler basement D&D scene, Joyce's house, Hopper's police station, Hawkins Lab, Mirkwood.

一款免费非商业同人游戏，灵感来自《怪奇物语》第一季，用 **Three.js + Rapier 物理** 打造，纯浏览器运行，免下载免安装。第三人称探索 1983 年的霍金斯：惠勒家地下室的龙与地下城、乔伊斯家、霍普的警局、霍金斯实验室、米尔克伍德森林。

**▶ Play the demo / 在线试玩:** https://ciouskeila-hue.github.io/gta-stranger-things/

> Hosted on GitHub Pages, deployed automatically from this repo's `web/` folder — always the latest build, bilingual subtitles included.
> 由 GitHub Pages 托管，从本仓库 `web/` 自动部署，始终是最新版（含中英双语字幕）。

## Status / 进度

- Chapters 0–1 playable: cutscenes, voiced dialogue, exploration, basic combat, Eleven's telekinesis.
- **Bilingual 中英双语**: UI, HUD, objectives and all dialogue subtitles are shown in Chinese + English (1,685-entry translation dictionary, line-by-line).
- Work in progress: lighting, character animation and performance still need love — that's where you come in.
- 序章+第一章可玩：过场、配音对话、探索、基础战斗、十一念力。
- **中英双语已上线**：界面、HUD、任务目标与全部对话字幕中英对照（1685 条词典逐条英译）。

## How to play / 操作

| Key | Action |
|---|---|
| W A S D | Move 移动 |
| Mouse | Camera 视角 |
| Shift | Sprint 疾跑 |
| Space | Jump / advance dialogue 跳跃 / 推进对话 |
| E | Interact 互动 |
| F / Q | Ability / combat 技能 / 战斗 |

Follow the on-screen objective (shown in Chinese + English). Dialogue advances with Space/click.

## Run locally / 本地运行

No build step. You just need Node.js:

```bash
git clone https://github.com/ciouskeila-hue/gta-stranger-things.git
cd gta-stranger-things
node serve.js 8080
# open http://localhost:8080
```

Any static file server works too — serve the `web/` folder.

## Contribute / 参与贡献

Contributors from anywhere in the world are welcome. No experience requirement — if you want to learn Three.js by shipping something real, this is a friendly place to start.

欢迎全球任何人参与，不要求经验——想边做边学 Three.js，这里很适合上手。

Ways to help / 可以帮忙的方向：

- **Three.js / WebGL devs** — lighting, post-processing, performance, mobile
- **3D artists** — character models, rigging, animation, props, environments
- **Sound / music** — 80s synth vibes
- **Writers / translators** — dialogue, subtitles in your language
- **Testers** — play it and open issues with screenshots

How / 方式：

1. Open an issue describing what you'd like to work on (or pick an existing one).
2. Fork, branch, make your change, open a PR. Small PRs are great.
3. Keep the game runnable from a static server — no build step, please.
4. Screenshots or a short clip in the PR help a lot.

## Tech / 技术

- Three.js (WebGL) rendering, Rapier physics (WASM)
- Plain JavaScript, no bundler — `web/` is served as-is
- Bilingual layer: `web/i18n.js` + `web/i18n-en.js`

## Disclaimer / 声明

Non-commercial fan project, not affiliated with Netflix. All rights to *Stranger Things* belong to their owners.

非商业同人作品，与 Netflix 无关。《怪奇物语》相关权利归原权利方所有。
