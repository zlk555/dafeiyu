# Android 开发者验证 · 有限范围分发（Limited Distribution）办理指南

> 适用：大肥鱼 v1.1.0（`com.dafeiyu.app`）。资料核对日期：2026-12-25。
> 官方文档：[有限分发账号指南](https://developer.android.com/developer-verification/guides/limited-distribution?hl=zh-cn) · [常见问题](https://developer.android.com/developer-verification/guides/faq?hl=zh-cn) · [开发者管理中心](https://android.google.com/developerconsole/developers?hl=zh-cn)

## 先说结论

- **有限范围分发账号**：免费、无需政府身份证件、需要 Google 账号 + 两步验证 + Google 支付资料 + 联系邮箱；可以登记应用，并与**最多 50 台**经用户明确授权的设备分享应用（二维码/链接 + 设备上同意）。
- **强制生效范围**：截至 2026-12-24，Android 开发者验证保护措施自 2026-09-30 起只在巴西、印度尼西亚、新加坡、泰国生效，计划 2027 年全球扩展。中国大陆的 ColorOS 17 设备目前不在首批强制执行地区；**ADB 安装始终不受影响**。因此，这项认证更多是为「后续在其他地区/设备上通过邀请安装」做准备，不办理也不影响你现在用 adb 安装。
- **当前这台电脑无法访问 Google**（`google.com`、`accounts.google.com`、`android.google.com`、`pay.google.com` 均连接失败），所以账号登录、两步验证、支付资料这些必须在**能访问 Google 的浏览器/网络**里由你本人完成；我不能也不应代你登录 Google 账号或接收验证码。

## 需要你准备

1. **Google 账号**（用于登录 Android Developer Console）。
2. **两步验证（2-Step Verification）**已开启：<https://myaccount.google.com/security>
3. **Google 支付资料（Google Payments profile）**已存在或可新建：<https://pay.google.com>（需要法定姓名和地址；有限分发账号用它管理法定名称/地址，不会收费）。
4. **联系邮箱**（仅供 Google 联系，不公开）。
5. 能稳定访问 Google 的网络，以及 Chrome/Edge 浏览器。

## 大肥鱼 v1.1.0 登记资料卡（可直接复制）

| 字段 | 值 |
|---|---|
| 应用名称（friendly display name） | `大肥鱼` |
| 软件包名称（Package name） | `com.dafeiyu.app` |
| 应用签名密钥 SHA-256 证书指纹 | `49fae2fd46a1b2a0693a85055118fcf1716fdf2fd7719da76da73a4fe31eedfe` |
| 签名证书 DN | `CN=DaFeiYu, OU=Personal, O=DaFeiYu, L=Beijing, ST=Beijing, C=CN` |
| 签名证书 SHA-1（如页面要求） | `2951a0b96ddba4e78b6b1430bdfc9f600e492626` |
| 版本 | `1.1.0`（versionCode `2`） |
| APK SHA-256 | `1425b3e00887557b724fbbf8a2e1a63aa7243a91f2a8a63418d1ab4ca1c61a87` |
| 发布 APK | <https://github.com/zlk555/dafeiyu-updates/releases/download/v1.1.0/dafeiyu-1.1.0.apk> |
| 源码 | <https://github.com/zlk555/dafeiyu> |

> 指纹必须是**同一个小写十六进制、不带冒号**的 SHA-256；不要填成 APK 的 SHA-256（两者不同，上面已分别列出）。
> 包名与签名密钥必须保持不变：以后发布的更新 APK 也必须用这把 keystore 签名，否则旧设备无法覆盖升级。

## 办理步骤

### 1. 创建账号（选择「有限范围分发」）

1. 在能访问 Google 的浏览器打开：<https://android.google.com/developerconsole/developers?hl=zh-cn>
2. 用你的 Google 账号登录。
3. 按页面提示创建开发者账号，账号类型选择 **有限范围分发 / Limited distribution**。
4. 如提示需要 Google 支付资料：关联已有资料或新建（填写法定姓名/地址）。
5. 填写联系邮箱，阅读并接受条款。
6. 该账号免费，**不会要求政府身份证件**。创建成功后进入 Android 开发者管理中心。

> 说明：有限分发账号以后可以迁移到「全面分发」账号，但反过来不行；如果以后想大规模分发，需要重新走全面分发认证（需要证件与费用）。

### 2. 注册软件包名称

1. 管理中心左侧进入 **Packages / 软件包**，点击 **Register package / 注册软件包**。
2. 填写：
   - Package name：`com.dafeiyu.app`
   - Display name：`大肥鱼`
   - Add key：`49fae2fd46a1b2a0693a85055118fcf1716fdf2fd7719da76da73a4fe31eedfe`
3. 提交后状态可能是「审核中 / In review」；通过后你会收到邮件通知，状态变为「已注册 / Registered」。

### 3. 证明所有权（只会在页面要求时出现）

如果管理中心提示该包名需要「证明所有权 / Prove ownership」，页面会给出**一段代码（挑战串）和具体说明**，要求把这段内容加入 APK 的资源文件后，用同一把私钥重新签名并上传 APK。

- 把那段代码/说明（可截图或复制文字，**不要包含密码或验证码**）发给我。
- 我会把挑战内容加入 `app/res/...`，用同一把 keystore 重新签名生成挑战用 APK，再回传给你上传。
- 如果页面没有要求（新包名可能自动跳过），直接等审核结果即可。

### 4. 分享给设备（最多 50 台）

账号与包名注册成功后，在管理中心里为该应用生成**邀请链接/二维码**，在目标设备上打开并确认同意安装即可（安全握手流程）。除你用 ADB 安装的这台手机外，其他非 ADB 安装的设备走这个邀请流程。

### 5. 完成后

- 记下注册成功的邮件/截图；状态应为「已注册」。
- 以后更新应用：继续使用同一 keystore 签名 → 上传 GitHub Release → 更新 `update.json`（应用内更新仍然走原来的流程）。
- 不要把 keystore 和口令发到任何仓库或聊天里。

## 我（助手）可以继续帮你做的事

- 根据管理中心页面提示，制作**所有权挑战 APK**并签名（需要你粘贴挑战串/说明）。
- 检查你填写的包名/指纹/APK 是否正确（可发截图或错误信息）。
- 如果登录/支付资料/两步验证页面出现错误，把报错文字或截图发来，我帮你判断原因与替代路径。
- 如果之后要迁移到全面分发或配置 Android Developer Console API，再一起处理。

## 当前进度与已知限制

- [x] 应用资料卡、签名指纹、APK 与更新源已准备好。
- [ ] 创建有限分发账号（需你本人登录 Google、2FA、支付资料）。
- [ ] 注册包名并完成可能的 APK 所有权挑战（挑战代码需要从管理中心获取）。
- [ ] 如有需要，为最多 50 台设备发送安装邀请。

参考：本机网络探测结果（2026-12-24）——`accounts.google.com`、`android.google.com`、`pay.google.com` 均不可达，因此以上 Google 侧操作无法在本机代为完成。
