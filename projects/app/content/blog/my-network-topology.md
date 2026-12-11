---
lang: zh
create: 2026-12-11
tags:
  - homelab
  - tailscale
  - headscale
  - openwrt
  - ipv6
cover: /images/blogs/my-network-topology/cover.jpg
coverAlt: 深色木桌上，一根暖琥珀色编织线笔直穿过两层磨砂玻璃隔板上的黄铜圆孔，一旁另有灰蓝色细线绕过隔板连接磨砂黑铝合金小型主机与黄铜节点块，隐喻双层 NAT 下的软路由、IPv6 直连打洞与 Tailscale 组网。
description: 双层 NAT 合租宽带下的个人网络拓扑实践：ImmortalWrt 软路由与 IPv6 Relay、自建 Headscale + Headplane 与国内 DERP、OpenClash nftables 旁路打洞，以及 Caddy 泛域名 HTTPS 内网服务接入。
ai:
  ratio: 60
  contributions:
    - model: Gemini 4 Neon
      ratio: 60
      note: 生成配置代码与 Mermaid 拓扑图，技术校对、润色与补充
---

# 我的网络拓扑：软路由、Tailscale 组网、IPv6 与打洞

## 本文简介

之前在大学宿舍的时候就研究过软路由、透明代理等技术（详见[这篇博客](/blog/n1-armbian-docker-openwrt-bypass-route)），当时校园网用闪讯拨号（PPPoE 协议）能拿到公网地址，配合 DDNS 就能直接回连，所以不太需要折腾 Tailscale。

工作后搬到出租屋，合租宽带的光猫不能改桥接，软路由只能通过上游光猫的 DHCP 拿到一个内网地址，因此只能架设虚拟局域网来实现远程访问。而架设虚拟局域网最核心的考验，就是 **NAT 穿透（STUN 打洞）** 以及与现有 **透明代理的和平共存**。

在这个「大 AI 时代」的背景下，Tailscale 这一原本偏小众的组网工具，已经逐渐成了个人数字基础设施里非常关键的一环。本文以我自己的网络架构为实践参考，梳理基于 Tailscale / Headscale 组网的完整方案、踩过的坑以及对应的解决方法。

## 我的网络拓扑图

如下是我的网络拓扑总览图：

```mermaid
flowchart TB
    subgraph CLOUD["云端控制面与中继"]
        HS["Headscale 控制面<br/>https://headscale.example.com<br/>Headplane / MagicDNS / Split DNS<br/>备用内嵌 DERP 443 / STUN 3478"]
        DERP["自建国内 DERP 节点<br/>低延迟中继 ~20ms<br/>DERP / STUN 自定义端口"]
    end

    subgraph REMOTE["外网终端"]
        LAPTOP["笔记本 (macOS)<br/>Tailscale 客户端<br/>100.64.0.1 | 按需使用 Exit Node"]
        PHONE["手机 (Android 免 Root)<br/>FlClash / Mihomo 内置 tsnet<br/>100.64.0.8 | Clash 与组网共存"]
    end

    ISP["运营商公网<br/>公网 IPv4 + 原生 IPv6 /64"]

    subgraph HOME_EDGE["家庭接入边界 (合租共享宽带)"]
        MODEM["运营商光猫 (路由/NAT 模式)<br/>192.168.1.1 (未改桥接)"]
        OTHER["其他租户设备<br/>直连光猫，不走软路由"]
    end

    subgraph ROUTER["软路由 (ImmortalWrt)"]
        WAN["WAN 口<br/>IPv4 192.168.1.x (双层 NAT)<br/>wan6: IPv6 Relay (master)"]
        OC["OpenClash 透明代理<br/>规则直连: Tailnet / 控制面 / DERP<br/>nftables 旁路: IPv4 & IPv6 UDP 41641, 41642, 3478, 13478"]
        FW["防火墙与转发<br/>IPv6 入站放行: wan -> lan UDP 41641<br/>IPv4 DNAT: 41641 -> Homelab<br/>UPnP / NAT-PMP (仅限软路由内层)"]
        RTS["软路由 Tailscale 节点<br/>100.64.0.2 | UDP 41642<br/>tailscale Zone (MASQUERADE)"]
        GUEST["访客网段 Guest VLAN<br/>192.168.y.0/24"]
    end

    subgraph LAN["家庭局域网 (192.168.x.0/24 + IPv6 Relay)"]
        LAN_DEV["局域网其他设备<br/>免装客户端经软路由访问 100.64.0.x"]

        subgraph HOMELAB["Homelab 服务器 (192.168.x.10 | 原生公网 IPv6 | 100.64.0.5)"]
            HL_TS["Tailscale 节点 (Exit Node)<br/>UDP 41641 | RouteAll: false"]
            CADDY["Caddy 统一反代 (HTTPS)<br/>*.homelab.example.com -> 100.64.0.5<br/>DNS-01 通配符证书"]
            RUSTDESK["RustDesk 自建服务 (Podman)<br/>hbbs: 21115-21116 / 21118-21119<br/>hbbr: 21117 (仅内网/Tailnet 接入)"]
            APPS["自托管应用集群<br/>AI / 知识库 / 生产力 / 媒体 / Syncthing"]
        end
    end

    %% 物理与基础路由链路
    ISP --- MODEM
    MODEM --- OTHER
    MODEM --- WAN
    WAN --- OC
    WAN --- FW
    FW --- GUEST
    FW --- RTS
    FW --- LAN_DEV
    FW --- HOMELAB

    %% Homelab 内部流量
    HL_TS --- CADDY
    CADDY --- APPS
    HL_TS --- RUSTDESK

    %% 控制面与中继链路
    LAPTOP -. "控制信令 / 密钥交换" .-> HS
    PHONE -. "控制信令 / Split DNS" .-> HS
    HL_TS -. "控制信令" .-> HS
    RTS -. "控制信令" .-> HS

    LAPTOP -. "打洞失败时兜底中继" .-> DERP
    PHONE -. "打洞失败时兜底中继" .-> DERP
    HL_TS -. "打洞失败时兜底中继" .-> DERP

    %% 实际数据平面直连
    LAPTOP == "IPv6 Direct 直连 (UDP 41641)" ==> HL_TS
    PHONE == "IPv6 Direct 直连 (UDP 41641)" ==> HL_TS
    LAN_DEV -- "经 tailscale Zone NAT" --> RTS
```

总结一下我的核心需求主要有三点：
1. 将家里的 Homelab / NAS 设备、手机、笔记本等终端放进同一个虚拟局域网内，并尽可能实现 P2P 直连。
2. 通过自定义域名 + HTTPS 访问 Homelab 上的自托管服务，内外网访问体验一致。
3. 在自家 Wi-Fi 下，局域网设备免装 Tailscale 客户端也能直接访问 Tailnet 内的其他节点，同时保证与软路由上的透明代理互不干扰。

## 基础网络知识

### 数据是怎么交换的

我们在浏览网页、玩网络游戏、看网络视频时，本质上都是本机设备（PC、手机或电视）与远程服务器之间的数据交换。

不严格地说，这种数据交换都基于一个个数据包。每个数据包就像一封信：信封外面写着发信人、收信人的地址信息，信封里面则是具体内容。由于单个信封的容量有限，大块数据会被拆分成多封信发送，收件人再按顺序拼装还原。

根据对可靠性的要求不同，传输需求分为两类：
1. **必须完整且有序**：例如下载一个程序或打开网页，缺失任何一个片段都无法正常运行。
2. **允许少量丢包、追求低延迟**：例如实时音视频流，丢失几毫秒的数据几乎不影响观感。

对应的传输层协议也分为两种：
1. **TCP 协议**：面向连接，通过确认与重传机制保证数据完整且有序，但建立和维护连接本身会带来额外开销。
2. **UDP 协议**：无连接，不保证送达也不保证顺序，但开销极小、延迟低。

日常使用中我们通常不直接操作 TCP/UDP，而是使用建立在它们之上的应用层协议，例如基于 TCP 的 HTTP、基于 UDP 的 RTP/RTCP。现代互联网也在基于 UDP 之上构建了可靠传输协议 QUIC，以及基于 QUIC 的 HTTP/3。

由于同一台设备会同时运行多个网络服务，数据包在 IP 地址之外还附带了**端口（Port）**——每个端口对应设备上的一个具体进程或服务，这样电脑才能一边浏览网页、一边看视频、一边同步文件。

> 以上只是便于理解的通俗解释，想要深入学习计算机网络相关知识，建议查阅专门教材或向 AI 进一步提问，本文不再展开。

### “打洞”是什么？

互联网中的每台设备并不一定都拥有唯一的公网 IPv4 地址，原因主要有三点：
1. **IPv4 地址枯竭**：IPv4 由 4 段 `0~255` 的数字组成，理论总量只有 $2^{32}$ 约 43 亿个。而全球人口已达 82~83 亿（2026 年），且 IPv4 中还有大量保留地址（如 `192.168.0.0/16` 私有内网、`127.0.0.0/8` 本地回环等）不能用于公网分配。
2. **IPv6 尚未完全替代 IPv4**：IPv6 理论地址数高达 $2^{128}$（约 $3.4 \times 10^{38}$ 个），但现实网络中仍有大量环境只提供 IPv4 或存在 IPv6 配置限制。
3. **安全隔离需求**：即便拥有公网 IPv6，出于网络安全与运营商策略考虑，内网设备通常也不会直接裸奔在公网上，仍需经过路由器防火墙控制入站流量。

先不看 IPv6，仅以 IPv4 为例，目前解决终端上网的通用机制就是 **NAT（网络地址转换）**。

终端通过 DHCP（或静态配置）在路由器/光猫子网内拿到一个私有地址；当它访问外网时，路由器会为这次会话分配一个公网端口，记录「内网 IP:端口 ↔ 公网 IP:端口」的映射表，会话结束后再回收该映射。

绕过 NAT 限制、让两个位于不同内网的设备直接建立 P2P 连接的过程，俗称**“穿透”或“打洞”**。根据 RFC 3489 的经典分类，不同 NAT 类型对打洞难度的影响很大（从易到难排序）：

- **完全圆锥型（Full Cone NAT）**：内网首次出站建立映射后，外部**任意 IP 和端口**发往该映射端口的数据包都会被转发到对应的内网节点。穿透最容易。
- **受限圆锥型（Restricted Cone NAT）**：仅允许曾收到过该内网节点出站报文的**外部 IP**（不限端口）向映射端口回发数据。
- **端口受限圆锥型（Port Restricted Cone NAT）**：比受限圆锥型更严格，同时限制外部的 **IP 和端口**。
- **对称型（Symmetric NAT）**：内网节点每次访问不同的外部目标，都会被重新分配一个新的映射端口，且只放行对应目标的回包。当通信双方均为对称型（或一端对称 + 另一端端口受限）时，传统 UDP 打洞极难成功，通常只能走中继（而若另一端为完全圆锥型或已配置固定端口转发，仍存在直连可能）。

家用宽带路由器大多采用端口受限圆锥型 NAT；但如果运营商启用了 **CGNAT（运营商级 NAT）**，连光猫 WAN 口拿到的都是运营商私网地址（如 `100.64.0.0/10`），穿透难度会进一步上升。

以我的家庭宽带为例：电信 FTTH 光纤入户，光猫拿到的是**真实公网 IPv4（无 CGNAT）**，但由于合租光猫无法改桥接，形成了**本地双层 NAT**：
`电信公网 IP` → `光猫 (192.168.1.1)` → `软路由 (192.168.x.1)` → `Homelab (192.168.x.10)`。

这也决定了后续必须同时处理好 IPv4 的端口转发/打洞，以及更优雅的 **IPv6 直连**。

## Tailscale 组网方案

Tailscale 官方提供开箱即用的 SaaS 控制面，不过我一贯遵循 self-hosted 优先的原则，选择了 **Headscale（控制面）+ Headplane（Web 管理后台）+ 自建国内 DERP（低延迟中继）** 的组合。

### Headscale + Headplane 自部署

#### 1. 域名解析
准备一个子域名指向控制面 VPS 的公网 IP：
`headscale.example.com` → `<VPS_IP>`（如 `203.0.113.10`）

> **关键点**：必须直连源站。如果使用 Cloudflare 托管 DNS，务必关闭小黄云（设为 **DNS Only**），否则内嵌 DERP 的 UDP 3478（STUN）端口无法通过代理，控制面的长连接也容易异常断开。

#### 2. 目录结构与 Docker Compose 部署

在 VPS 上创建 `/opt/headscale` 目录：

```text
/opt/headscale/
├── compose.yaml
├── config/
│   ├── config.yaml      # Headscale 主配置
│   └── derp.yaml        # 自定义国内 DERP 配置
├── data/                # SQLite 数据库与私钥（自动生成）
├── headplane/
│   └── config.yaml      # Headplane 主配置
└── headplane-data/      # Headplane 持久化数据
```

编写 `compose.yaml`：

```yaml
services:
  headscale:
    image: headscale/headscale:0.29.8   # 建议锁定具体版本，避免 latest 自动跨版本升级
    container_name: headscale
    volumes:
      - ./config:/etc/headscale
      - ./data:/var/lib/headscale
    ports:
      - "127.0.0.1:8080:8080"           # 仅监听本机，强制 HTTP/HTTPS 流量走 Nginx
      - "3478:3478/udp"                 # 内嵌 DERP 的 STUN 端口，需对外暴露 UDP
    command: serve
    restart: always

  headplane:
    image: ghcr.io/tale/headplane:0.8.2
    container_name: headplane
    restart: unless-stopped
    ports:
      - "127.0.0.1:13000:3000"          # 仅监听本机，由 Nginx /admin 反代
    volumes:
      - ./headplane/config.yaml:/etc/headplane/config.yaml
      - ./config:/etc/headscale
      - ./headplane-data:/var/lib/headplane
      - /var/run/docker.sock:/var/run/docker.sock
```

#### 3. Headscale 配置（`config/config.yaml`）

直接从 Headscale 官方仓库下载对应版本的默认 `config-example.yaml` 作为基础，**只需修改以下 3 处**（地址池 `prefixes`、SQLite WAL、Noise 密钥等保持默认，TLS 留空交给 Nginx 处理）：

1. **对外访问地址与容器监听地址**：
```yaml
server_url: https://headscale.example.com
listen_addr: 0.0.0.0:8080              # 默认 127.0.0.1，容器内需改为 0.0.0.0
```

2. **开启内嵌 DERP（备用），并引入自定义国内 DERP 文件**：
```yaml
derp:
  server:
    enabled: true                      # 默认 false
    region_id: 999
    region_code: "headscale"
    region_name: "Headscale Embedded DERP"
    stun_listen_addr: "0.0.0.0:3478"
    private_key_path: /var/lib/headscale/derp_server_private.key
    automatically_add_embedded_derp_region: true
    # 若经 Nginx 反代建议留空，由客户端按 server_url 解析域名；
    # 若直接暴露且需要 Exit Node 场景下不依赖 DNS 直连内嵌 DERP，可填写公网 IP：
    # ipv4: "203.0.113.10"
    # ipv6: ""
  # urls 保持默认（保留 Tailscale 官方 DERP 作为最终兜底）
  paths:
    - /etc/headscale/derp.yaml         # 默认为空，引入自定义国内 DERP
```

3. **MagicDNS 与内网域名解析**：
开启 MagicDNS 后，Tailnet 内可直接通过 `homelab.tailnet.internal` 访问设备；配合 `extra_records` 或公网泛解析 + Split DNS 还能让自有域名直接指向内网 Homelab。
```yaml
dns:
  base_domain: tailnet.internal        # 默认 example.com，改为自定义内网域
  override_local_dns: false            # 默认 true；设为 false 时 global 仅作补充兜底，不接管日常本地 DNS
  nameservers:
    global:                            # 在默认 Cloudflare DNS 基础上补充国内 DNS
      - 1.1.1.1
      - 1.0.0.1
      - 223.5.5.5
      - 2606:4700:4700::1111
      - 2606:4700:4700::1001
    split:                             # 可选：为内网服务域配置 Split DNS（绕开本地路由器 DNS 重绑定拦截）
      homelab.example.com:
        - 223.5.5.5
        - 1.1.1.1
  extra_records:                       # 可选：静态指向 Homelab 节点 IP（注意：Headscale 不支持通配符）
    - name: homelab.lan
      type: A
      value: 100.64.0.5
    - name: homelab.example.com
      type: A
      value: 100.64.0.5
```

> **为什么同时配置了 `extra_records` 与 `split`？**  
> Headscale 的 `extra_records` 目前**不支持通配符**（无法直接填写 `*.homelab.example.com`），所以我把 `*.homelab.example.com -> 100.64.0.5` 配在了公网权威 DNS（如 Cloudflare / 阿里云解析）中。但部分公司 Wi-Fi 或家用路由器的本地 DNS 会启用**重绑定保护（DNS Rebind Protection）**，拦截返回 `100.64.0.0/10` 保留地址的解析结果；此时通过 `nameservers.split` 把 `homelab.example.com` 子域的查询定向发往 `223.5.5.5` / `1.1.1.1`，就能在 Tailnet 客户端上稳定解析全部泛域名（如果内网部署了 AdGuard Home / CoreDNS，也可以直接把 `split` 指向自建 DNS）。

#### 4. Headplane 配置（`headplane/config.yaml`）

Headplane 挂载在同域名的 `/admin` 路径下，无需额外申请子域名，并通过 Docker Socket 与 Headscale 容器联动：

```yaml
server:
  host: "0.0.0.0"
  port: 3000
  base_path: "/admin"
  base_url: "https://headscale.example.com"
  cookie_secret: "<32位随机字符串，可用 openssl rand -hex 16 生成>"
  cookie_secure: true
  data_path: "/var/lib/headplane"

headscale:
  url: "http://headscale:8080"             # 通过 Compose 内网直连 Headscale
  public_url: "https://headscale.example.com"
  config_path: "/etc/headscale/config.yaml"

integration:
  docker:
    enabled: true
    container_name: "headscale"
    socket: "unix:///var/run/docker.sock"
```

> **安全与备份提示**：
> - 将宿主机 `/var/run/docker.sock` 直接挂载给暴露在公网 `/admin` 的容器存在较高权限风险（等同于可操作宿主机 Docker）。建议限制 `/admin` 仅允许 Tailnet 或可信 IP 访问、开启 OIDC / 强 API Key 鉴权，或者在中间加一层 `docker-socket-proxy` 收窄权限（不追求面板自动重启 Headscale 时也可以关闭 `docker` 集成）。
> - 记得定期备份 `/opt/headscale/data`（SQLite 数据库及服务端私钥），迁移服务器时只需原样恢复即可保留全部节点与状态。

#### 5. Nginx 反向代理与 HTTPS

宿主机使用 Nginx + Certbot（Let's Encrypt）统一处理 HTTPS，并将 `/` 与 `/admin` 分别转发给 Headscale 和 Headplane：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;                # 若 VPS 无公网 IPv6，可删除此行
    http2 on;
    server_name headscale.example.com;

    ssl_certificate /etc/letsencrypt/live/headscale.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/headscale.example.com/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    # Headplane 管理后台
    location ^~ /admin {
        proxy_pass http://127.0.0.1:13000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_buffering off;
    }

    # Headscale 控制面 + 内嵌 DERP
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 必须开启协议升级与关闭缓冲，否则控制流和内嵌 DERP 无法维持长连接
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_buffering off;
    }
}

server {
    listen 80;
    listen [::]:80;                     # 若 VPS 无公网 IPv6，可删除此行
    server_name headscale.example.com;
    return 301 https://$host$request_uri;
}
```

### DERP 节点自部署（国内低延迟中继，可选）

客户端优先尝试 P2P 直连，但在跨网或严格 NAT 下打洞失败时，流量会回退到 DERP 中继。自建一个国内云主机 DERP 节点（延迟 ~15-20ms）能大幅改善兜底体验，而且**不需要域名和备案**，通过 IP + 非标端口即可接入。

在准备部署 DERP 的国内云服务器上操作（需先确保 Headscale 已正常运行）：

1. 在该服务器安装 Tailscale 客户端并接入自己的 Headscale 控制面（用于开启客户端身份校验，防止中继节点被陌生人白嫖）。**务必带上 `--login-server`**，否则直接执行 `tailscale up` 会连向 Tailscale 官方控制面，导致后续 `DERP_VERIFY_CLIENTS=true` 校验失败并拒绝你自己的节点：

```bash
tailscale up --login-server=https://headscale.example.com
```

2. 通过 Docker Compose 部署 `ip_derper`（记得同时在云服务器安全组与宿主机防火墙放行 `13477/tcp` 和 `13478/udp`）：

```yaml
services:
  derper:
    image: ghcr.io/yangchuansheng/ip_derper
    container_name: derper
    restart: always
    environment:
      - DERP_ADDR=:13477
      - DERP_VERIFY_CLIENTS=true
    ports:
      - "13477:13477"
      - "13478:3478/udp"
    volumes:
      - /var/run/tailscale/tailscaled.sock:/var/run/tailscale/tailscaled.sock
```

3. 回到 Headscale 服务器，在 `config/derp.yaml` 中写入该节点信息：

```yaml
regions:
  901:
    regionid: 901                  # 自定义区域 ID 建议 >= 900，避免与官方区域冲突
    regioncode: hangzhou           # 自定义
    regionname: Aliyun Hangzhou    # 自定义
    nodes:
      - name: 901a
        regionid: 901
        hostname: "198.51.100.20"  # 替换为自建 DERP 节点公网 IP
        ipv4: "198.51.100.20"
        stunport: 13478            # 非标 UDP 端口
        derpport: 13477            # 非标 TCP 端口（无需 80/443 备案）
        stunonly: false
        insecurefortests: true     # IP 直连 + 自签证书场景跳过域名证书校验
        canport80: false
```

4. 重启 Headscale 后生效，在客户端执行 `tailscale netcheck` 即可看到自定义的国内 DERP 出现在延迟列表首位。

### 客户端接入、Exit Node 与验收

控制面与中继就绪后，按如下步骤创建用户、签发注册密钥并接入终端：

1. **创建用户与 Pre-Auth Key**（也可直接在 Headplane `/admin` 页面中操作）：

```bash
# 在 VPS 上创建用户并生成有效期 24 小时的可复用预认证密钥
docker exec -it headscale headscale users create default
docker exec -it headscale headscale preauthkeys create --user default --reusable --expiration 24h
```

2. **Homelab（Linux）接入并配置为 Exit Node**：
   - 在 `/etc/default/tailscaled` 中显式固定 `PORT="41641"`，然后开启系统 IP 转发并加入 Tailnet。
   - 这里特意加上 `--accept-routes=false`（对应客户端配置里的 `RouteAll: false`），防止 Homelab 接收其他节点通告的路由导致局部路由冲突或环路：

```bash
# 开启 IPv4 / IPv6 内核转发（Exit Node 必需）
printf "net.ipv4.ip_forward = 1\nnet.ipv6.conf.all.forwarding = 1\n" | sudo tee /etc/sysctl.d/99-tailscale.conf
sudo sysctl -p /etc/sysctl.d/99-tailscale.conf

# 接入 Headscale（或加上 --auth-key <KEY> 免交互认证）
sudo tailscale up --login-server=https://headscale.example.com --advertise-exit-node --accept-routes=false
```

   - 在 Headscale 服务端批准 Exit Node 路由（或在 Headplane 节点详情页直接勾选启用）：

```bash
docker exec -it headscale headscale nodes list-routes
docker exec -it headscale headscale nodes approve-routes --identifier <NODE_ID> --routes 0.0.0.0/0,::/0
```

3. **软路由与桌面终端接入**：
   - **ImmortalWrt 软路由**：将本机 `tailscaled` 端口改到 `UDP 41642`（与 Homelab 的 `41641` 错开），执行 `tailscale up --login-server=https://headscale.example.com` 接入。
   - **笔记本（macOS 等）**：使用官方客户端时把控制面服务器切换到 `https://headscale.example.com` 登录；平时仅直连访问内网服务，外出连不安全 Wi-Fi 需要借用家庭网络出口时再按需开启 Exit Node。

4. **基础验收**：
   接入完成后，先运行 `tailscale status` 确认节点状态正常，再用 `tailscale netcheck` 检查 `UDP: true`、`IPv6: true`、`MappingVariesByDestIP: false` 以及自建国内 DERP 延迟，最后用 `tailscale ping <节点名>` 观察是否能从 `via DERP(...)` 顺利切换到 `direct`。

## 软路由方案

### ImmortalWrt

我的家庭主路由运行的是 **ImmortalWrt**（J1900 小主机），承担了整个局域网的流量调度与网络边界职责：
- **基础路由与隔离**：划分主局域网（`192.168.x.0/24`）和访客网络 Guest VLAN（`192.168.y.0/24`），防止访客设备触碰 Homelab。
- **IPv6 中继**：在光猫无法改桥接、不分配 PD 前缀的情况下，把原生公网 IPv6 透传给内网设备。
- **透明代理**：运行 OpenClash，同时通过规则和防火墙旁路避免干扰 Tailscale。
- **Tailscale 网关**：在软路由自身运行一个 Tailscale 节点，让局域网其他设备免装客户端即可访问 Tailnet。

### 光猫、交换机、AP 面板配置

合租宽带最麻烦的地方在于**不能影响其他租户的正常上网**，因此拓扑上要严格做好边界：

1. **光猫（`192.168.1.1`）**：保持默认路由 + NAT 模式不改桥接；其他租户设备继续直连光猫 Wi-Fi 或 LAN 口，与我的子网完全隔离。
2. **软路由 WAN 口**：接在光猫的千兆 LAN 口上，DHCP 获取 `192.168.1.x`（建议在光猫里绑定静态 DHCP，方便做端口转发）。
3. **交换机与 AP 面板**：全部接在软路由 LAN 口之后，无线 AP 设为 **纯 AP / 桥接模式**，关闭自身 DHCP 与 NAT，避免出现三层 NAT。
4. **光猫侧端口转发 vs DMZ**：
   - 在合租共享光猫环境下，**优先只转发特定的 P2P 端口**（例如只把 `UDP 41641` 转发给软路由 WAN IP），而不是盲目把软路由设为 DMZ 主机。
   - 虽然 DMZ 只承接未命中现有连接表的入站包、通常不影响其他租户正常刷视频，但单端口转发影响面最小，也避免和其他租户的 UPnP/联机需求冲突。

### NAT、打洞与 IPv6

在双层 NAT 环境下，我的策略是 **IPv4 做好基础转发，主力直连靠原生 IPv6**。

#### 1. IPv4 侧（双层 NAT 兜底）
- 外层光猫将 `UDP 41641` 转发到软路由 WAN IP（或开启 UPnP）。
- 软路由防火墙配置 IPv4 DNAT，将 `UDP 41641` 转发给 Homelab（`192.168.x.10:41641`），同时开启内层 UPnP / NAT-PMP。
- Homelab 上的 Tailscale 固定监听 `UDP 41641`，软路由自身的 Tailscale 节点改用 `UDP 41642`，避免端口冲突。

#### 2. IPv6 侧（彻底绕过 NAT 实现直连）
IPv6 没有 NAT，只要两端都有公网 IPv6 地址且防火墙放行对应 UDP 端口，Tailscale 就能直接建立端到端直连（`direct [240e:...]:41641`），稳定性远高于双层 NAT 下的 IPv4 打洞。

但光猫路由模式下常见两个坑：
- 光猫只给下游分了一个 `/64` 网段，不提供 Prefix Delegation（PD），软路由无法再拆分前缀下发给 LAN；
- 或者在默认 `ra=server` 模式下，由于拿不到上游 PD 前缀或没有合法的 IPv6 默认路由，OpenWrt 自身的 `odhcpd` 会向下游下发 `preferred_lifetime: 0`（已弃用状态）的前缀或只发 ULA 内网地址，导致 Linux/macOS 拒绝使用该前缀生成公网地址（若抓包发现是光猫自身发送了弃用前缀，也需在光猫侧检查 RA 设置）。

**ImmortalWrt 解决方案（IPv6 Relay 模式）**：
（注：OpenWrt / ImmortalWrt 默认 IPv6 WAN 接口名为 `wan6`，如果你手动改过接口名称请相应替换。）

1. 在 `/etc/config/dhcp` 中将 `wan6` 设为中继主接口（`master '1'`、`ignore '1'`），并为 `wan6` 与 `lan` 同时开启 `ra`、`dhcpv6`、`ndp` 中继：

```ini
# /etc/config/dhcp
config dhcp 'wan6'
    option interface 'wan6'
    option ignore '1'
    option master '1'
    option ra 'relay'
    option dhcpv6 'relay'
    option ndp 'relay'

config dhcp 'lan'
    option interface 'lan'
    option ra 'relay'
    option dhcpv6 'relay'
    option ndp 'relay'
```

2. 在 `/etc/config/firewall` 添加入站放行规则，允许 `wan -> lan` 方向的 **IPv6 UDP `41641`** 流量通过：

```ini
# /etc/config/firewall
config rule
    option name 'Allow-Tailscale-IPv6-Homelab'
    option src 'wan'
    option dest 'lan'
    option family 'ipv6'
    list proto 'udp'
    option dest_port '41641'
    option target 'ACCEPT'
```

配置完成后重载 `odhcpd` 与防火墙，Homelab 就能拿到运营商原生公网 IPv6 地址，外网的笔记本和手机可以直接通过 IPv6 打通直连。

> **两个常见踩坑点**：
> - **光猫自带的 IPv6 防火墙（SPI）**：不少运营商光猫默认启用了较严格的 IPv6 防火墙，会在流量到达软路由前直接丢弃外网主动发来的 UDP 入站包。若软路由已放行却仍退回 DERP，记得进入光猫后台检查并关闭（或调低）IPv6 防火墙级别。
> - **排错缓存小贴士**：配置完入站放行后，如果从 Homelab 侧 `tailscale ping <手机/电脑>` 发现仍显示 `via DERP`，不一定代表入站失败——远端客户端往往会缓存旧的 NetMap 停留在中继状态，从**外网终端主动发起一次 `tailscale ping homelab`**（或重连一下客户端）通常就能立刻切到 IPv6 Direct。

顺带一提，家用宽带的 IPv6 前缀在光猫重拨或重启后会变化，而 Tailscale 守护进程会自动把最新探测到的 IPv6 端点同步给 Headscale，这正好省去了过去逐台设备维护 DDNS 的麻烦。

### 透明代理和 Tailscale 接入

这一块是整个方案里最容易踩坑的地方，主要解决三个问题：

#### 1. 解决 OpenClash 透明代理破坏 STUN 与打洞
**现象**：明明光猫不是对称 NAT，但 `tailscale netcheck` 却报告 `MappingVariesByDestIP: true`（假对称 NAT），或者节点把海外代理服务器的 IPv6 当成了自己的公网端点上报给 Headscale，导致打洞彻底失败。

**原因**：
- `tailscale netcheck` 会使用随机临时端口向国内外多个 STUN 服务器（默认 `UDP 3478` 及自建 DERP 的 `UDP 13478`）发包；如果海外 STUN 走了代理、国内 STUN 走了直连，守护进程看到不同出口 IP 就会误判为对称 NAT。
- 如果 IPv6 UDP 被 TProxy 劫持，WireGuard 流量也会被送进代理节点，远端根本无法向代理 IP 打洞。
- 需要注意**方向与端口**：Homelab 出站 WireGuard 数据包的**源端口（`sport`）**是 `41641`，目的端口往往是对方 NAT 映射后的随机端口；而软路由本机 Tailscale 节点（`UDP 41642`）流量走的是路由器自身的 **`output` 链**而非局域网的 `prerouting` 链。

**解决方案（规则直连 + 底层 nftables 旁路）**：
1. **分流规则直连**：在 OpenClash 规则中将 Tailnet 网段（`100.64.0.0/10`）、Headscale 控制面域名、自定义 DERP 节点 IP 全部设为 `DIRECT`。
2. **nftables 底层绕过 TProxy**：在 OpenClash 自定义防火墙脚本（`/etc/openclash/custom/openclash_custom_firewall_rules.sh`）中，在 `openclash_mangle` / `openclash_mangle_v6` 以及本机出站链 `openclash_mangle_output` / `openclash_mangle_output_v6` 头部插入 `return` 规则：

```sh
# /etc/openclash/custom/openclash_custom_firewall_rules.sh
# 放在 "#===================== NFTABLES 防火墙设置 =====================#" 之后

# 1. 局域网设备（Homelab 等）与 tailscale0 网卡流量绕过 OpenClash mangle 链（IPv4 & IPv6）
for chain in openclash_mangle openclash_mangle_v6; do
  nft insert rule inet fw4 $chain position 0 iifname "tailscale0" counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 oifname "tailscale0" counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp dport 41641 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp sport 41641 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp dport 3478 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp dport 13478 counter return 2>/dev/null
done

# 2. 软路由本机 Tailscale 节点（UDP 41642）与本机 STUN 探测绕过 output 链
for chain in openclash_mangle_output openclash_mangle_output_v6; do
  nft insert rule inet fw4 $chain position 0 udp dport 41642 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp sport 41642 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp dport 3478 counter return 2>/dev/null
  nft insert rule inet fw4 $chain position 0 udp dport 13478 counter return 2>/dev/null
done
```

配置后重启 OpenClash，可通过 `nft list chain inet fw4 openclash_mangle`（及 `_v6` / `_output` 链）确认规则已位于链首且命中计数正常增长。

#### 2. 局域网设备免装客户端访问 Tailnet
为了满足「回家连上 Wi-Fi 就能直接访问 Tailnet 内其他设备」的需求，我在软路由自身也跑了一个 Tailscale 节点（`100.64.0.2`，监听 `UDP 41642`）：

1. 在 ImmortalWrt `/etc/config/firewall` 中新建名为 `tailscale` 的 Zone 绑定 `tailscale0` 网卡，开启 **IP 动态伪装（MASQUERADE）** 并允许 `lan -> tailscale` 转发：

```ini
# /etc/config/firewall
config zone
    option name 'tailscale'
    list device 'tailscale0'
    option input 'ACCEPT'
    option output 'ACCEPT'
    option forward 'ACCEPT'
    option masq '1'

config forwarding
    option src 'lan'
    option dest 'tailscale'
```

2. 在 `/etc/config/dhcp` 的 `dnsmasq` 段中把 MagicDNS 域转发给软路由本机的 `100.100.100.100`，同时把自有服务域加入重绑定保护白名单（避免 `dnsmasq` 拦截返回 `100.64.0.x` 的解析记录）：

```ini
# /etc/config/dhcp (添加到 config dnsmasq 段下)
list server '/tailnet.internal/100.100.100.100'
list rebind_domain 'homelab.example.com'
```

这样局域网内任何未安装 Tailscale 的设备，都能直接通过 `100.64.0.x`、`homelab.tailnet.internal` 或 `*.homelab.example.com` 访问 Tailnet 节点。

#### 3. 移动端（Android 免 Root）代理与组网共存
Android 系统同一时间只允许激活一个 VPN 服务，原生 Tailscale App 和代理 App 无法同时开启。我的解法是在手机端使用支持内置 **`tsnet`** 的代理客户端（如 FlClash / Mihomo 内核）：直接在代理配置文件中接入 Headscale 控制面，将 Tailnet 作为代理内核的一个出站/分流规则运行，从而在**免 Root** 的前提下实现透明代理与 Tailscale 组网同时在线，并且同样能走 IPv6 直连回家。

关于完整的 Mihomo 覆写脚本、`fake-ip-filter` 与分流规则配置细节，可以参考我之前单独整理的教程：[Android 系统免 Root 实现 Clash 和 Tailscale（Headscale 自部署）共存终极教程](/blog/android-clash-tailscale-config)。

## 内网服务访问：自定义泛域名与 Caddy HTTPS

开篇提到的第二个核心需求，是让内外网都通过统一的自定义域名 + HTTPS 访问 Homelab 服务。这套链路在我的拓扑里靠「**公网泛域名解析 + Caddy DNS-01 通配符证书**」闭环：

1. **解析链路统一**：在域名托管商（如 Cloudflare）配置 `*.homelab.example.com` 的 `A` 记录指向 Homelab 的 Tailscale 地址 `100.64.0.5`。在家里通过软路由的 `rebind_domain` 白名单与 `tailscale` Zone 转发访问；在外部网络通过各端 Tailnet 规则与 Split DNS 访问。同一组域名在所有环境都指向 `100.64.0.5`，无需区分内外网两套地址。
2. **Caddy DNS-01 通配符证书**：由于 Homelab 并没有向公网开放 80/443 端口，传统的 HTTP-01 验证无法签发证书，因此使用内置 DNS 插件（如 `caddy-dns/cloudflare`）编译的 Caddy，通过 **DNS-01 Challenge** 自动申请并续期 `*.homelab.example.com` 通配符证书：

```text
# Caddyfile（需使用包含 cloudflare DNS 插件的 Caddy 二进制或容器镜像）
*.homelab.example.com {
    tls {
        dns cloudflare {env.CLOUDFLARE_API_TOKEN}
    }

    @ai host ai.homelab.example.com
    handle @ai {
        reverse_proxy 127.0.0.1:3000
    }

    @notes host notes.homelab.example.com
    handle @notes {
        reverse_proxy 127.0.0.1:5230
    }
}
```

3. **非 HTTP 服务同样收口在内网**：像拓扑图里通过 Podman 部署的自建 RustDesk（`hbbs` / `hbbr`）以及 Syncthing 等服务，同样不向公网光猫做任何端口映射，所有设备直接通过 `100.64.0.5`（或 `homelab.tailnet.internal`）在 WireGuard 加密隧道内部直连使用。

## 实测效果与总结

全部配置落地后，在外网移动网络或公司 Wi-Fi 环境下，各节点通常会在几秒内自动从国内 DERP 兜底切换到 IPv6 点对点直连（以下为脱敏后的参考输出）：

```bash
$ tailscale netcheck
Report:
        * UDP: true
        * IPv4: yes, 203.0.113.x:xxxxx
        * IPv6: yes, [240e:...]:41641
        * MappingVariesByDestIP: false
        * Nearest DERP: Aliyun Hangzhou
        * DERP latency:
                - hangzhou: 18.4ms (Aliyun Hangzhou)
                - headscale: 152.1ms (Headscale Embedded DERP)

$ tailscale ping homelab
pong from homelab (100.64.0.5) via DERP(hangzhou) in 38ms
pong from homelab (100.64.0.5) via [240e:...]:41641 in 12ms
```

这套方案基本解决了合租双层 NAT 环境下的远程访问痛点：
- **组网可控**：Headscale + Headplane 掌控控制面，自建国内 DERP 保证 ~20ms 的兜底体验，原生 IPv6 Relay 绕过 NAT 实现主力直连；
- **代理和平共存**：通过 ImmortalWrt nftables 链旁路与移动端 Mihomo `tsnet` 内核融合，打洞和日常分流互不干扰；
- **内外网体验一致**：局域网免装客户端即可访问 Tailnet，所有自托管服务统一收口在 `*.homelab.example.com` + HTTPS 下，兼顾了安全边界与日常使用的顺手程度。
