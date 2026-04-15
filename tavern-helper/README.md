# Tavern Helper 调用方式

这个目录提供了一个给酒馆助手脚本调用小手机的桥接脚本：

- `mobile-phone-helper.js`

## 用法

在酒馆助手脚本里导入：

```javascript
import 'https://testingcf.jsdelivr.net/gh/<你的用户名>/<你的仓库名>@main/tavern-helper/mobile-phone-helper.js';

await window.MobilePhoneTavernHelper.openGallery();
```

或打开指定应用：

```javascript
import 'https://testingcf.jsdelivr.net/gh/<你的用户名>/<你的仓库名>@main/tavern-helper/mobile-phone-helper.js';

await window.MobilePhoneTavernHelper.openMobilePhoneApp('messages');
```

## 结合 Tavern Helper 模板的最小脚本

按 `StageDog/tavern_helper_template` 的写法，酒馆助手脚本可以直接 `import` 远程脚本后调用：

```javascript
import 'https://testingcf.jsdelivr.net/gh/<你的用户名>/<你的仓库名>@main/tavern-helper/mobile-phone-helper.js';

export async function main() {
  await window.MobilePhoneTavernHelper.openGallery();
}

await main();
```

如果你更习惯通过按钮或命令去执行，也可以把 `main` 里的内容换成：

```javascript
await window.MobilePhoneTavernHelper.openMobilePhoneApp('profile');
```

如果脚本运行时这个 mobile 扩展已经安装并启用，也可以直接调用项目内置桥接：

```javascript
await window.MobilePhoneBridge.openGallery();
```

## 可用方法

- `window.MobilePhoneTavernHelper.waitForMobilePhone()`
- `window.MobilePhoneTavernHelper.showMobilePhone()`
- `window.MobilePhoneTavernHelper.openMobilePhoneApp(appName)`
- `window.MobilePhoneTavernHelper.openGallery()`
- `window.MobilePhoneTavernHelper.toggleMobilePhone()`

## 相册应用名

当前相册入口仍然使用应用 ID `profile`，只是界面文案已经显示为“相册”。
