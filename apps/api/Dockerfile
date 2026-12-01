# The API image that the Cloudflare Container runs. Wrangler builds it from the
# repository root at each deploy, for linux/amd64. See
# docs/contributing/setup/deploy.md.

# The base image is pinned by the digest of its multi-platform index, so a
# retag of 1.4.2-slim changes nothing. Update both lines together.
# The install runs on the machine that builds, for the platform of the image,
# so a build on an arm64 laptop needs no emulator.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61 AS install
ARG TARGETARCH
WORKDIR /repo
COPY . .
# Only the API workspace and the packages it uses, with no dev dependencies.
# No install script runs: the API needs none, and the app's would patch One.
RUN bun install --frozen-lockfile --production --filter api --ignore-scripts \
    --os=linux --cpu="$(if [ "$TARGETARCH" = amd64 ]; then echo x64; else echo "$TARGETARCH"; fi)"

FROM oven/bun:1.4.2-slim@sha256:cb3bbbb08e13a4a2ff400f24c7a2a1d5efa83f6ef8544d52d95a519631e2fc61
# The migrations are .sql files next to each package's code, and the API reads
# them from disk at start, so the image holds the sources, not a bundle.
COPY --from=install /repo /repo
WORKDIR /repo/apps/api
ENV NODE_ENV=production
# Each studio request must carry the owner's Cloudflare Access token. See
# apps/api/src/access.ts.
ENV API_IDENTITY=cloudflare-access
ENV PORT=4000
EXPOSE 4000
USER bun
CMD ["bun", "src/main.ts"]
