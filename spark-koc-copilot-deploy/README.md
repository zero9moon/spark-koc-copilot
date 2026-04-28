# 星火 KOC 操盘手

React + Express 全栈 MVP。生产环境由 Express 同时提供前端静态页面和 `/api` 接口，因此线上只需要部署一个 Node Web Service。

## 本地启动

```bash
cd D:\spark-koc-copilot\client
npm install
npm run build

cd D:\spark-koc-copilot\server
npm install
npm start
```

打开 `http://localhost:3001`。

## 环境变量

在 `server/.env` 或线上平台配置：

```env
OPENAI_API_KEY=你的 DeepSeek API Key
BASE_URL=https://api.deepseek.com/v1
MODEL=deepseek-chat
ENABLE_DEMO_FALLBACK=true
TAVILY_API_KEY=你的 Tavily API Key
```

## Render 部署

1. 将本项目推送到 GitHub。
2. 打开 Render，选择 `New` -> `Blueprint`。
3. 选择仓库，Render 会读取 `render.yaml`。
4. 在环境变量里填入 `OPENAI_API_KEY` 和 `TAVILY_API_KEY`。
5. 部署完成后，访问 Render 分配的 HTTPS 域名。

`render.yaml` 默认使用 `starter` 实例和 1GB Persistent Disk，用于稳定运行和保存账号历史数据。如果只做免费临时演示，可以把 `plan: starter` 改成 `plan: free`，并移除 `disk` 与 `DATA_DIR`。

## Railway / Docker 部署

项目也提供 `Dockerfile`。部署时设置同样的环境变量即可，容器端口为 `3001`。
