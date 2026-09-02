# ============================================================
#  煜林质量管理平台 —— 生产镜像
#
#  设计取向：可靠 > 镜像小。
#  这是一台厂内 / 云上的单机服务器，不是需要横向扩容的集群，
#  镜像大 300MB 无所谓，但半夜起不来就是事故。
#  所以运行阶段保留完整依赖（含 prisma CLI 与 tsx）——
#  容器启动时要自己建表、必要时写入初始数据，缺了这两个就得人工介入。
# ============================================================
FROM node:20-bookworm-slim

# openssl 是 Prisma 查询引擎的运行时依赖；tzdata 让容器里的时间是北京时间
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl ca-certificates tzdata postgresql-client \
 && rm -rf /var/lib/apt/lists/*
ENV TZ=Asia/Shanghai
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

WORKDIR /app

# 先装依赖，利用 Docker 层缓存：只要 package.json 没变就不重装
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# 用 PostgreSQL 的 schema 生成客户端（pick-schema.mjs 认 DATABASE_URL）
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

COPY scripts/docker-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["npm", "run", "start"]
