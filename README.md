# 🎄 2026 Christmas Tree · 年度回忆录 (Gemini 版本)

3D 螺旋照片圣诞树 + 12 个磨砂玻璃彩色光球礼盒 + 月度 3D 双面翻页相册 + 语音搜索 + 摄像头手势 + 9:16 竖屏上下分屏录屏模式。

## 在新设备上快速启动

需要 Node.js 20+（处理视频与 HEIC 另外需要 `ffmpeg`）。

```bash
npm install
npm run dev
```

启动后打开 `http://127.0.0.1:5175/`（首次无个人素材时会自动加载内置示范相册）。

## 导入个人照片与视频回忆录

1. 将照片（JPG / PNG / HEIC / WebP）和视频（MP4 / MOV / M4V）放入 `public/memories/`。
2. 如包含 iPhone `.HEIC` 照片，在 macOS 上可先用原生 `sips` 完整解码分块图：
   ```bash
   mkdir -p public/_heic_decoded
   sips -s format jpeg -Z 1600 public/memories/*.HEIC public/memories/*.heic --out public/_heic_decoded
   ```
3. 运行导入脚本（自动读取拍摄时间、过滤横屏、转码视频并生成 `public/memories.json`）：
   ```bash
   npm run import
   ```
4. 刷新浏览器即可看到你的专属 3D 照片圣诞树。
