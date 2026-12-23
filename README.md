# StorySprout · 英文绘本逐句跟读应用（网站版 + Android APK + iOS 原生版）

面向学生的英文绘本逐句阅读与朗读训练应用，支持 **网站版（公网 / PWA）**、**安卓手机 APK** 与 **iOS 原生 SwiftUI 版**，内置 **ElevenLabs V4 / 美式 & 英式示范发音**、**多厂商世界大模型**、**上传照片定制专属卡通绘本** 与 **二维码/短链分享**。

## 一键公网部署 & 安卓 APK 下载

- **🚀 一键部署到 Render（永久公网链接）**：[点击前往 Render 部署](https://render.com/deploy?repo=https://github.com/samtondream/storybook-read-aloud)
- **📱 直接下载安卓安装包（APK）**：[下载 StorySprout-android.apk](https://github.com/samtondream/storybook-read-aloud/releases/download/android-latest/StorySprout-android.apk)
  - 安卓 APK 内置完整离线绘本、跟读评测与系统语音，装上即可直接使用；点击顶栏 **「🌐 服务器」** 填入你的 Render 公网地址即可连接云端 **ElevenLabs V4 发音、世界大模型与照片定制画师**。

---

## 核心功能

1. **逐句顺序跟读与闯关解锁**：必须完成当前句朗读并通过准确度校验后才能解锁下一句；未通过时标注未识别词汇与练习建议并支持重试。
2. **ElevenLabs V4 + 正宗美式 (`en-US`) & 英式 (`en-GB`) 示范发音**：
   - 支持 **ElevenLabs V4 (`eleven_v4` / `eleven_v4_turbo` / `eleven_v3`)** 情感语气标签与 100+ 语种中英混读（AI 老师讲解与点评可直接发声朗读）。
   - 四层无缝降级：`ElevenLabs V4 → OpenAI TTS → Edge Neural → macOS/浏览器/Android/iOS 系统语音`，并带 MP3 磁盘缓存。
3. **接入世界大模型（5 项 AI 能力）**：
   - 支持 **Google Gemini** (`gemini-3.8-flash` / `gemini-4-argon` / `gemini-4-neon`)、**OpenAI GPT** (`gpt-4.1-mini` / `gpt-4.1` / `gpt-4o`)、**Anthropic Claude** (`claude-sonnet-4-20250514`)、**DeepSeek** (`deepseek-chat` / `deepseek-reasoner`)、**OpenRouter** 及任意 **OpenAI 兼容接口**。
   - **📸 照片定制专属卡通绘本**：上传孩子照片 → 生成专属卡通主角 → 编写故事 → 绘制全书一致插画。
   - **AI 绘本创作**、**AI 读音教练**、**AI 逐句精讲**、**AI 难度改编**。
4. **一键分享给朋友**：
   - 网站右上角「📤 分享给朋友」及每本绘本卡片可生成 **可扫码 SVG 二维码** 与 **专属绘本短链接**（`/?share=<code>`）。
   - 支持配置 `APP_ACCESS_CODE` 访问口令与 AI 限流。

---

## 本地开发与测试

```bash
cp .env.example .env   # 可选：填入 ElevenLabs / Gemini / OpenAI / Claude / DeepSeek Key
npm start              # 启动 http://localhost:3456
npm test               # 运行全量自动化测试
```
