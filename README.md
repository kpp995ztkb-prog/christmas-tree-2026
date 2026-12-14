# 🎄 Christmas Tree 2026 · 3D 交互式年度回忆录

[![Live Demo](https://img.shields.io/badge/Live_Demo-在线体验-e6a496?style=flat&logo=githubpages&logoColor=white)](https://kpp995ztkb-prog.github.io/christmas-tree-2026/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-R3F-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-Hand_Tracking-0097A7)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F7D274.svg)](./LICENSE)

用一棵可以**隔空手势召唤、旋转、拆礼物、3D 翻页**的午夜星空 3D 照片圣诞树，收藏一整年的照片与视频回忆。  
专为 **9:16 竖屏录屏（小红书 / 抖音 / Reels）** 与桌面宽屏双模式打造，所有素材与摄像头手势 **100% 本地离线处理**。

<p align="center">
  <img src="./docs/preview-summon.jpg" width="49%" alt="Spiral Magic Summon Preview" />
  <img src="./docs/preview-lit.jpg" width="49%" alt="Lit Star & Frosted Lantern Gifts Preview" />
</p>

---

## ✨ 核心亮点 Features

- **🪄 魔法画圈召唤开场**：每次进入默认空白午夜蓝飘雪画布，伸出食指画圈（或鼠标拖拽画圈）即可让照片树沿着发光魔法光带与星尘粒子一圈圈螺旋升起；转到顶端自动点亮立体暖金五角星，魔法光带优雅消散。
- **🎁 12 个内发光磨砂玻璃礼盒**：每个礼盒对应 1 个月份（`JANUARY` ～ `DECEMBER`），内置柔和彩色光球与地面倒影；悬停 **2 秒**自动拆开（亦支持点击/捏合立即打开）。
- **📖 3D 双面翻页月度画册**：真实 `0° → 180°` 双面纸页翻转 + 动态折痕光影 + 左右多层白边叠页，支持**无限循环翻页**，视频与 Live Photo 翻到即自动循环播放。
- **🖐️ 离线摄像头隔空手势**：基于本地 MediaPipe `HandLandmarker`（双手 21 点识别），内置 3D 捏合防抖与「先张手激活」防误触机制。
- **📱 默认 9:16 竖屏录屏工作台**：左上角微发光标题 + 右上角悬浮镜像摄像头齐平布局，控制按钮全部置于画框外，Mac 按 `Shift + ⌘ + 5` 框选中间画框即可一镜到底直出成片（亦可一键切回宽屏）。

---

## 🖐️ 手势交互速查 Hand Gestures

| 手势动作 | 功能说明 | 鼠标 / 键盘替代 |
| :--- | :--- | :--- |
| **☝️ 食指在空中画圈**（单手或掌上画圈） | 召唤圣诞树由下向上螺旋生长并点亮星星 | 鼠标左键拖拽画圈 |
| **✋ 张掌左右移动** | 控制圣诞树顺 / 逆时针旋转 | 鼠标拖拽旋转 / 滚轮缩放 |
| **👉 指尖移动悬停** | 悬停照片时卡片 3D 弹出；悬停礼盒 **2 秒**自动打开 | 鼠标悬停 / 点击 |
| **👌 先张手 → 再捏合** | 精准点击（放大拍立得 / 打开礼盒 / 播放暂停视频） | 鼠标左键点击 |
| **👋 张掌左右快速横挥** | 月度 3D 相册上一页 / 下一页 | 点击两侧叠页或按 `←` / `→` |
| **🖐️ 五指张开静止停留** | 退出大图 / 合上相册 / 返回主树景 | 按 `Esc` 或点右上角 `×` |

---

## 🚀 快速开始 Quick Start

> 环境要求：**Node.js 20.19+**（推荐 22+），导入个人视频/HEIC 需本机安装 **ffmpeg**。

```bash
# 1. 克隆仓库
git clone https://github.com/kpp995ztkb-prog/christmas-tree-2026.git
cd christmas-tree-2026

# 2. 安装依赖
npm install

# 3. 启动本地开发服务器
npm run dev
```

打开浏览器访问 **http://127.0.0.1:5175/**（首次无个人素材时会自动加载内置示范相册）。

---

## 📸 换成你自己的年度照片与视频

1. **导出原图与视频**（推荐在 Mac「照片」App 选中素材后点 `File → Export → Export Unmodified Original`，以完整保留原始拍摄日期），放入 `public/memories/`。
2. **（macOS 含 iPhone `.HEIC` 时推荐）** 先用系统原生 `sips` 完整拼接 HEIC 分块图：
   ```bash
   mkdir -p public/_heic_decoded
   sips -s format jpeg -Z 1600 public/memories/*.HEIC public/memories/*.heic --out public/_heic_decoded
   ```
3. **运行一键导入脚本**（自动读取 EXIF/视频拍摄时间、过滤横屏、转码 MOV 为浏览器可播 MP4，并生成 `public/memories.json`）：
   ```bash
   npm run import
   ```
4. 强制刷新浏览器（`⌘ + Shift + R`）即可看到属于你的专属 3D 圣诞树！

---

## 🗂️ 项目结构 Project Structure

```text
christmas-tree-2026/
├── .github/workflows/ci.yml       # GitHub Actions 自动构建检查
├── docs/                          # README 展示预览图
├── public/
│   ├── demo/                      # 内置示范相册（无个人素材时自动降级展示）
│   ├── memories/                  # 放置个人照片与视频（已写入 .gitignore，不上传）
│   └── hand_landmarker.task       # MediaPipe 离线手势识别模型
├── scripts/
│   └── import-media.mjs           # 本地媒体扫描、EXIF 日期解析、HEIC/MOV 处理管线
├── src/
│   ├── main.jsx                   # React 应用入口
│   ├── App.jsx                    # 主状态编排、9:16 / 宽屏布局切换与手势分发
│   ├── components/
│   │   ├── ChristmasTree3D.jsx    # Three.js 3D 螺旋树、魔法光带、顶星、飘雪与磨砂礼盒
│   │   ├── HandTracker.jsx        # 镜像摄像头 Canvas 与 MediaPipe 手势采集
│   │   ├── MonthlyNotebook.jsx    # 3D 双面翻页月度画册（无限循环 + 视频直播）
│   │   └── FocusPolaroid.jsx      # 竖版白边拍立得聚焦卡片与视频播放器
│   ├── utils/
│   │   └── treeMath.js            # 螺旋分布几何算法与防误触 3D 手势状态机
│   └── styles/
│       └── App.css                # 午夜星空主题、9:16 竖屏适配与 3D 翻页样式
├── index.html
├── package.json
├── vite.config.js
└── LICENSE
```

---

## 🎨 自定义配置 Customization

- **修改标题文案**：编辑 `src/App.jsx` 中的 `.title-block` 三行标题。
- **调整礼盒悬停打开时间**：编辑 `src/components/ChristmasTree3D.jsx` 中的 `dwellRef` 阈值（默认 `2.0` 秒）。
- **默认宽屏或 9:16 竖屏**：编辑 `src/App.jsx` 中的 `useState(true)`（`xhsMode`）。

---

## 🔒 隐私说明 Privacy

`.gitignore` 已默认忽略 `public/memories/*`、`public/_cache/`、`public/_heic_decoded/` 与 `public/memories.json`。你的私人照片、视频及实时摄像头画面**全程仅在本机浏览器处理，绝不上传至任何远程服务器**。

## 📄 License

[MIT](./LICENSE)
