# Hawkins 1983 — an open-world browser game
# 霍金斯1983 — 浏览器开放世界大游戏

### 🎮 A [l0veyou.com](https://l0veyou.com) game — by [l0veyou](https://l0veyou.com)

A free, non-commercial open-world game set in a small American town in 1983 — a boy goes missing, lights flicker, and something is very wrong beneath the surface. Built with **Three.js + Rapier physics**, it runs entirely in the browser — no download, no install. Explore the whole town in third person: a basement tabletop-game night, a worried mother's house, the police station, a secretive national laboratory, and the dark woods at the edge of town.

一款免费非商业开放世界大游戏：1983年，美国小镇，一个男孩失踪，灯光无故闪烁，平静表面下藏着超自然事件。用 **Three.js + Rapier 物理** 打造，纯浏览器运行，免下载免安装。第三人称探索整个小镇：地下室的桌游之夜、焦急母亲的家、警局、神秘的国家实验室、镇边幽暗的森林。

**▶ Play the demo / 在线试玩:** https://ciouskeila-hue.github.io/hawkins-1983/  ·  **More from the maker:** [l0veyou.com](https://l0veyou.com) — free AI image & video generation, no login needed.

> Hosted on GitHub Pages, deployed automatically from this repo's `web/` folder — always the latest build, bilingual subtitles included.
> 由 GitHub Pages 托管，从本仓库 `web/` 自动部署，始终是最新版（含中英双语字幕）。

## Status / 进度

- Chapters 0–1 playable: cutscenes, voiced dialogue, exploration, basic combat, and a mysterious girl's telekinesis.
- **Bilingual 中英双语**: UI, HUD, objectives and all dialogue subtitles are shown in Chinese + English (1,685-entry translation dictionary, line-by-line).
- The story starts from a familiar 1983 disappearance but diverges into its own storyline — later chapters go places no TV season ever did.
- 剧情从1983年的失踪案开始，但走向自己的故事线，后续章节是完全原创的发展。
- Work in progress: lighting, character animation and performance still need love — that's where you come in.
- 序章+第一章可玩：过场、配音对话、探索、基础战斗、神秘少女的念力。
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
git clone https://github.com/ciouskeila-hue/hawkins-1983.git
cd hawkins-1983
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

Non-commercial fan-made project, not affiliated with any TV network or streaming service. All referenced rights belong to their respective owners.

非商业同人作品，与任何电视台/流媒体无关，相关权利归原权利方所有。

---

## Made by l0veyou / 出品

This game is made by **[l0veyou.com](https://l0veyou.com)** — free, unlimited AI image generation in your browser (no login), plus AI video. Come say hi: https://l0veyou.com

本游戏由 **[l0veyou.com](https://l0veyou.com)** 出品——浏览器里免费无限 AI 生图（免登录），还有 AI 视频。欢迎来玩：https://l0veyou.com
