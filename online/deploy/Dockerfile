FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund && rm -rf /root/.npm node_modules/three/examples node_modules/three/src
COPY lib lib
COPY online online
COPY public public
COPY packs packs
COPY host host
COPY library library
COPY voice voice
USER node
EXPOSE 8420
HEALTHCHECK --interval=30s --timeout=4s --start-period=15s CMD ["node", "-e", "fetch('http://127.0.0.1:8420/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--max-old-space-size=600", "online/server.js"]
