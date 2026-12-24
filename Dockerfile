# Compose uses only the compiled Nuxt output as the build context.
FROM node:22-bookworm-slim
WORKDIR /srv/rail
COPY . .
USER node
CMD ["node", "server/index.mjs"]
