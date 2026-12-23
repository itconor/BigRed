FROM node:22-bookworm-slim
WORKDIR /app
# The voice runs on the CPU; without this the installer fetches several hundred MB of GPU files.
ENV NODE_ENV=production BIGRED_DOCKER=1 ONNXRUNTIME_NODE_INSTALL_CUDA=skip
# ffmpeg cuts the film clips.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY server.js ./
COPY lib lib
COPY public public
COPY packs packs
COPY host host
COPY library library
COPY voice voice
RUN mkdir data && chown node:node data
USER node
EXPOSE 8420
HEALTHCHECK --interval=30s --timeout=4s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8420/').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server.js"]
