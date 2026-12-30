# PageMint

面向 Amazon listing 的多用户图片生产工具。当前版本支持：

- 登录注册与多用户隔离
- 商品分析与 Prompt 套餐生成
- Amazon 工作流与自由生图页
- 竞品 ASIN / 图片销售策略拆解与差异化图组建议
- 通过 `amazon-image-worker` 统一中转图片生成
- 生图结果统一上传腾讯云 COS
- 用户历史页与管理员生图调用记录页

## 当前架构

- 前端：Next.js 14 + React + TailwindCSS
- 数据库：PostgreSQL + Prisma
- 认证：邮箱密码 + 数据库 session
- 文本分析：OpenAI-compatible text provider pool
- 图片生成：本地建单 + 远端 `amazon-image-worker`
- 图片存储：Tencent Cloud COS

## 核心能力

- `/amazon`
  - 上传商品信息和参考图
  - 先跑分析，再生成 Prompt 套餐，再做单张或整套图
- `/playground`
  - 独立测试提示词、尺寸、比例和参考图
- `/1688`
  - 输入 1688 商品链接或 offerid，获取并展示商品图片
  - 勾选最多五张图片后，直接进入现有 Amazon 分析、Prompt 和生图工作流
- `/competitor-strategy`
  - 竞品通过 Amazon 站点 + ASIN 自动读取图集，或按商品页顺序上传 1–9 张图片
  - 我方商品为可选输入，支持同样的站点 + ASIN 或上传图片方式，无需填写已有卖点
  - 识别逐图销售任务、图序、信息密度和反复卖点，并评价版式、配色、文案等审美表现
  - 提炼竞品中值得参考的表达方式，同时输出视觉证据缺口和差异化图片策略
- `/history`
  - 普通用户查看自己的分析记录和生图记录
- `/admin/image-records`
  - 管理员查看全站生图调用日志、命中 provider、耗时、状态和产出图片

## 环境变量

复制 `.env.example` 为 `.env.local`：

```bash
cp .env.example .env.local
```

必填变量说明：

```env
# Database
DATABASE_URL=postgresql://user:password@host:5432/amazon_image_agent

# App secrets
APP_SECRET=replace_with_a_long_random_secret
PROVIDER_KEY_ENCRYPTION_KEY=replace_with_a_second_long_random_secret
APP_BASE_URL=https://your-agent.example.com

# Remote image worker bridge
IMAGE_WORKER_BASE_URL=https://your-image-worker.example.com
IMAGE_WORKER_API_KEY=worker_api_key_for_agent
IMAGE_WORKER_TIMEOUT_MS=15000

# Resend email
RESEND_API_KEY=re_xxxxxxxxx
RESEND_FROM=noreply@your-domain.com

# Tencent COS
COS_SECRET_ID=your_cos_secret_id
COS_SECRET_KEY=your_cos_secret_key
COS_REGION=ap-guangzhou
COS_BUCKET=your-bucket-name
COS_PUBLIC_BASE_URL=https://your-bucket-name.cos.ap-guangzhou.myqcloud.com

# Canopy API（ASIN 商品读取首选）
CANOPY_API_KEY=your_canopy_api_key

# Pangol ScrapeAPI（ASIN 商品读取备用、WIPO 外观专利检索）
PANGOL_SCRAPEAPI_API_KEY=your_pangol_scrapeapi_key

# Optional bootstrap admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=change_me_please
```

说明：

- `APP_SECRET` 用于 session token 哈希
- `PROVIDER_KEY_ENCRYPTION_KEY` 用于加密数据库里的上游 provider key
- `IMAGE_WORKER_BASE_URL` 和 `IMAGE_WORKER_API_KEY` 用于把生图任务提交到 `amazon-image-worker` 的 OpenAI-compatible 图片接口
- `RESEND_API_KEY` 和 `RESEND_FROM` 用于注册邮箱验证码发送
- `CANOPY_API_KEY` 用于按 Amazon ASIN 优先读取商品标题和图集；Canopy 未配置或读取失败时自动回退到 Pangol
- `PANGOL_SCRAPEAPI_API_KEY` 用于 Amazon 商品读取兜底，并供合规体检检索 WIPO 外观专利
- 文本 provider 仍通过数据库维护
- 运行时不读取 `TEXT_KEY`、`TEXT_URL`、`TEXT_MODEL` 这类环境变量
- 图片 provider 改由 `amazon-image-worker` 自己维护
- 文本 provider 的 base URL、model、优先级和 key 仍通过脚本或后台写入

## 本地启动

### 1. 安装依赖

```bash
npm install
```

### 2. 生成 Prisma Client

```bash
npm run prisma:generate
```

### 3. 初始化数据库结构

```bash
npm run db:push
```

### 4. 初始化管理员账号

```bash
npm run db:seed
```

如果 `.env.local` 里配置了 `ADMIN_EMAIL` 和 `ADMIN_PASSWORD`，这个步骤会创建或更新管理员账号。

### 5. 写入至少一个文本 provider

示例：

```bash
PROVIDER_NAME=text-primary \
PROVIDER_VENDOR=openai-compatible \
PROVIDER_BASE_URL=https://www.uocode.com/v1 \
PROVIDER_MODEL=gpt-5.4 \
PROVIDER_API_KEY=your_text_api_key \
PROVIDER_PRIORITY=100 \
PROVIDER_ENABLED=true \
npm run text-provider:upsert
```

如果你要加 backup provider，再执行一次，换一组名字、URL、model 和 key 即可。`PRIORITY` 越小优先级越高。

### 6. 启动开发服务器

```bash
npm run dev
```

默认打开 `http://localhost:3000`。

## 数据与路由说明

### 用户与权限

- 普通用户：
  - 可以使用 `/amazon` 和 `/playground`
  - 可以查看 `/history`
- 管理员：
  - 拥有普通用户全部能力
  - 可以查看 `/admin/image-records`

### 生图链路

`/api/generate` 现在的行为：

1. 校验登录态
2. 写入生图请求记录
3. 按请求内容把任务提交到 `amazon-image-worker`
   - 无参考图：`POST /v1/async/images/generations`
   - 有参考图：`POST /v1/async/images/edits`
4. 当前页和 `/history` 轮询本地记录，本地再同步远端状态
5. 远端 worker 自己完成 provider fallback、出图和 COS 上传
6. agent 只保存本地历史、状态和积分

### 分析链路

- `/api/analyze/stream`
- `/api/analyze/prompts`

都会要求登录，分析结果会落库，供 `/history` 回看。
- 文本分析、Prompt 生成从数据库读取 text provider，按优先级顺序 fallback。
- `/api/analyze/stream` 先完成表单解析、积分校验并创建分析记录，再开始返回流式进度；记录 ID 由前端生成并通过 `X-Analysis-Id` 返回。流式连接被代理或浏览器打断时，前端会用这个 ID 轮询 `/api/analyze/{id}` 恢复结果，不会卡在进度条上。
- `/compliance` 只需上传 1–6 张图片，提供 Amazon / Temu、美国 / 澳大利亚和主图 / 辅图选项，检查平台图片规范、图片内文字与 Logo、外观设计专利相似性、版权与素材风险；结果会写入脱敏后的 AI 操作审计，不要求输入品牌名、标题、关键词或描述。外观专利和视觉 IP 结果均为初步风险筛查，不能替代法律意见。
- `/competitor-strategy` 的竞品输入支持站点 + ASIN 自动取图或上传图片；我方商品为可选，并支持相同的两种输入方式。结果同时拆解每张图的销售任务、整套顺序、重复卖点和审美表现；可以参考竞品中有效的版式、配色、构图与文案，但每项参考都要给出差异化处理。提供我方图片时会比较视觉证据缺口；未提供时只输出待核对项，不断言我方一定缺少。

## 常用脚本

```bash
npm run dev
npm run build
npm run prisma:generate
npm run db:push
npm run db:seed
npm run text-provider:upsert
```

## Railway 部署说明

仓库里的 `.railway/railway.ts` 已经配置好构建、预部署（执行 Prisma 迁移和 seed）、启动命令和健康检查 `/api/health`。修改后运行 `railway config plan` / `railway config apply` 生效。

### 1. 创建 Railway 项目和 PostgreSQL

在 Railway 创建项目后添加 PostgreSQL 服务。应用服务的 `DATABASE_URL` 使用 Railway 变量引用：

```env
DATABASE_URL=${{Postgres.DATABASE_URL}}
```

### 2. 配置应用环境变量

在 Railway 应用服务里设置：

- `DATABASE_URL`
- `APP_SECRET`
- `PROVIDER_KEY_ENCRYPTION_KEY`
- `APP_BASE_URL`
- `IMAGE_WORKER_BASE_URL`
- `IMAGE_WORKER_API_KEY`
- `IMAGE_WORKER_TIMEOUT_MS`
- `JUSTONE_API_TOKEN`
- `RESEND_API_KEY`
- `RESEND_FROM`
- `COS_SECRET_ID`
- `COS_SECRET_KEY`
- `COS_REGION`
- `COS_BUCKET`
- `COS_PUBLIC_BASE_URL`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `CANOPY_API_KEY`
- `PANGOL_SCRAPEAPI_API_KEY`
- `ZPAY_PID`
- `ZPAY_KEY`
- `ZPAY_PRODUCT_NAME`

建议：

- `APP_SECRET` 和 `PROVIDER_KEY_ENCRYPTION_KEY` 都使用高强度随机字符串；一旦部署后不要随意更换，否则数据库里的 provider key 将无法解密
- `APP_BASE_URL` 使用当前 agent 服务的 Railway HTTPS 公网地址，用于接收远端 worker 回调（末尾不要带 `/`）
- `COS_PUBLIC_BASE_URL` 使用你 bucket 的公网访问域名

### 3. 部署

将仓库连接到 Railway 应用服务并部署 `main` 分支，或使用 CLI：

```bash
railway link
railway up
```

预部署阶段会自动执行：

```bash
npm run db:push
npm run db:seed
```

### 4. 配置远端图片 worker

确认应用环境变量中配置：

```bash
IMAGE_WORKER_BASE_URL=https://your-image-worker.example.com
IMAGE_WORKER_API_KEY=worker_api_key_for_agent
IMAGE_WORKER_TIMEOUT_MS=15000
APP_BASE_URL=https://your-agent.up.railway.app
```

### 5. 写入文本 provider

如果数据库中还没有文本 provider，需要在 Railway 应用服务的 Shell 中执行一次或多次：

```bash
PROVIDER_NAME=text-primary \
PROVIDER_VENDOR=openai-compatible \
PROVIDER_BASE_URL=https://www.uocode.com/v1 \
PROVIDER_MODEL=gpt-5.4 \
PROVIDER_API_KEY=your_text_api_key \
PROVIDER_PRIORITY=100 \
PROVIDER_ENABLED=true \
npm run text-provider:upsert
```

也可以部署后用管理员账号登录 `/admin/providers` 添加。

### 6. 上线后检查

按这个顺序验证：

1. 能访问 `/register` 与 `/login`
2. 管理员账号能登录
3. 普通用户能进入 `/amazon` 和 `/playground`
4. 生图成功后返回的是 COS URL
5. `/history` 能看到自己的分析与生图记录
6. `/admin/image-records` 能看到 provider、上游 URL、尝试次数、耗时和结果图
7. `/admin/providers` 能管理文本 provider；图片 provider 在 `amazon-image-worker` 侧维护

## Provider 管理建议

当前版本支持两种维护方式：

- 管理员后台：`/admin/providers`
- 脚本维护：适合初始化或批量导入

推荐做法：

- `primary` 用主线路
- `backup-*` 用备用线路
- 通过 `PROVIDER_PRIORITY` 控制优先级
- 故障时文本链路会在单次请求内顺序 fallback

Key 存储策略：

- key 会先在应用层加密
- 数据库存的是密文，不是明文
- 管理后台只支持写入或轮换新 key，不会显示旧 key
- 解密依赖 `PROVIDER_KEY_ENCRYPTION_KEY`

## 迁移说明

当前版本已经移除 agent 本地图片执行主链路：

- 不再依赖本地 image provider 池
- 不再在本仓库内消费图片队列
- 图片生成统一通过 `amazon-image-worker` 执行
- 最终仍返回 COS URL

如果你之前的部署环境里还保留旧的 `IMAGE_PROXY_SECRET`，现在可以删除。

## License

MIT
