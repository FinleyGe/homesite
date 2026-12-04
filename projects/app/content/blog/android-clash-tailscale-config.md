---
lang: zh
create: 2026-12-01
tags:
  - android
  - clash
  - tailscale
  - headscale
cover: /images/blogs/android-clash-tailscale-config/cover.jpg
coverAlt: 深色木桌上两路编织线缆汇入黄铜与玻璃分流盒并合为一路的静物摄影，隐喻 Clash 与 Tailscale 共存分流。
description: 利用新版 Mihomo 内核原生 Tailscale 出站支持，在 Android 免 Root 环境下通过 Clash 覆写脚本接入自部署 Headscale，实现 Clash 与 Tailscale 共存分流。
ai:
  ratio: 65
  contributions:
    - model: Gemini 4 Neon
      ratio: 65
      note: 编写 Mihomo 附加覆写脚本代码
---

# Android 系统免 Root 实现 Clash 和 Tailscale（Headscale 自部署）共存终极教程

## 简述

Android 系统限制同时只能有一个活跃的 VPN 连接，导致 [Tailscale](https://tailscale.com/) 和 Clash 无法同时启用。

**终极方案**：使用新版 [Mihomo](https://github.com/MetaCubeX/mihomo) 内核的 Clash 客户端（我选择的是 [FlClash](https://github.com/chen08209/FlClash) v0.9.5），利用 Mihomo 内核原生的 Tailscale 支持把 [Headscale](https://github.com/juanfont/headscale) 接入为 Clash 的一个普通出站节点。彻底停用 Tailscale App，由 Clash 规则统一分流。

## 附加覆写脚本

```js
function main(config) {
  const HEADSCALE = {
    proxyName: "Headscale",
    hostname: "android-mihomo",
    controlUrl: "https://headscale.example.com",
    authKey: "REPLACE_WITH_YOUR_PREAUTH_KEY",
    stateDir: "./tailscale",
    acceptRoutes: true,
    domains: [],      // 仅在启用 Headscale MagicDNS 且需解析 base_domain 时填写
    subnetCidrs: [],  // 除 100.64.0.0/10 外需要走隧道的局域网段
    dialerProxy: "",  // 控制面/DERP 可直连时留空，延迟更低
  };

  // 1. 注入 tailscale 出站节点
  config.proxies = Array.isArray(config.proxies) ? config.proxies : [];
  config.proxies = config.proxies.filter((p) => p && p.name !== HEADSCALE.proxyName);
  config.proxies.push({
    name: HEADSCALE.proxyName,
    type: "tailscale",
    hostname: HEADSCALE.hostname,
    "control-url": HEADSCALE.controlUrl,
    "auth-key": HEADSCALE.authKey,
    "state-dir": HEADSCALE.stateDir,
    ephemeral: false,
    udp: true,
    "accept-routes": HEADSCALE.acceptRoutes,
    ...(HEADSCALE.dialerProxy ? { "dialer-proxy": HEADSCALE.dialerProxy } : {}),
  });

  // 2. 合并 fake-ip-filter（避免内网域名被 Fake-IP 污染）
  config.dns = config.dns || {};
  const existingFilters = Array.isArray(config.dns["fake-ip-filter"])
    ? config.dns["fake-ip-filter"]
    : [];
  config.dns["fake-ip-filter"] = Array.from(
    new Set([...existingFilters, "*.example.com", "*.homelab.example.com"])
  );

  // 3. 置顶 Headscale 分流规则
  const headscaleRules = [
    `DOMAIN,${new URL(HEADSCALE.controlUrl).hostname},DIRECT`,
    `DOMAIN-SUFFIX,homelab.example.com,${HEADSCALE.proxyName}`,
    `IP-CIDR,100.64.0.0/10,${HEADSCALE.proxyName},no-resolve`,
    ...HEADSCALE.subnetCidrs.map((cidr) => `IP-CIDR,${cidr},${HEADSCALE.proxyName},no-resolve`),
  ];

  // 注意：移除原来给独立 Tailscale App 用的 100.64.0.0/10,DIRECT 和 100.100.100.100/24,DIRECT
  const myRules = [
    "DOMAIN-SUFFIX,example.com,DIRECT",
  ];

  const oldRules = Array.isArray(config.rules) ? config.rules : [];
  config.rules = [...headscaleRules, ...myRules, ...oldRules];

  return config;
}
```

### authKey 生成

先 `headscale users list` 查出数字 ID，再用 `headscale preauthkeys create --user <ID> --expiration 24h`，
或者直接在 [Headplane](https://github.com/tale/headplane) 等 admin 前端生成。

### 规则设置

以前开独立 Tailscale App 时需要让 Clash 对 `100.64.0.0/10` 和 `100.100.100.100/24` 放行（`DIRECT`）。
现在改由 Clash 内置 Headscale 节点接管后，继续 `DIRECT` 会把流量发往手机物理网卡。同理，如果父域名配了 `DOMAIN-SUFFIX,example.com,DIRECT`，走内网的子域名规则必须排在它前面。
解法：删掉旧的 `100.64.0.0/10,DIRECT` 与 `100.100.100.100/24,DIRECT`，改为路由到 Headscale 出站，并将 `homelab.example.com` 规则置顶。
