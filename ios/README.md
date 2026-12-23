# StorySprout iOS 原生版 (SwiftUI)

位于 `ios/` 目录，包含两部分：

1. **`ios/StorySproutCore/`**：零外部依赖 Swift Package，封装与网站版一致的逐句评测（支持英式/美式拼写与同音容错）、顺序解锁状态机、绘本导入解析、适龄绘本自动生成与美式/英式音色目录。
2. **`ios/StorySproutApp/`**：基于 iOS 16+ SwiftUI 的原生应用，包含书架、逐句跟读闯关、文件导入与自动生成四大模块，以及原生 `AVSpeechSynthesizer` + `SFSpeechRecognizer` 语音能力。

## 示范发音与美式/英式口音

- 可在跟读页面或右上角口音设置中选择 **🇺🇸 美式发音 (`en-US`)** 或 **🇬🇧 英式发音 (`en-GB`)**，以及 **绘本童声 / 清晰女声 / 温暖男声**。
- 优先支持连接 Mac 局域网内的 StorySprout 服务端 `/api/tts` 播放真人级神经网络音频并本地缓存；离线或未配置服务地址时，自动挑选 iOS 系统内最高质量的对应口音语音（优先 `.premium` Siri/超清 > `.enhanced` 增强语音 > 系统默认）。
- 如需进一步提升离线音质，可在 iPhone **设置 → 辅助功能 → 朗读内容 → 声音 → 英语（美国/英国）** 下载增强/Siri 语音。

## 在 Xcode 中运行

1. 使用 Xcode 15/16 打开 `ios/StorySprout.xcodeproj`。
2. 选择 `StorySprout` Scheme 与目标设备（iPhone 真机或 iOS 16+ 模拟器），配置个人 Apple ID Signing Team 后点击 Run (`⌘R`)。
3. （可选）如需使用神经网络示范音色，可在 Mac 启动 `npm start`，并在 App 右上角「发音与口音设置」填入 `http://<Mac局域网IP>:3456`。

## 运行 Swift 核心单元测试

```bash
cd ios/StorySproutCore
swift test
```
