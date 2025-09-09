# Multi-stage Dockerfile for AI Career Counselor Backend
# Optimized for Indian Government Security Requirements

# Stage 1: Base Image with Security Updates
FROM node:18 AS base
# Security: Update packages and install dependencies
RUN apt-get update && apt-get upgrade -y && \
    apt-get install -y --no-install-recommends \
    dumb-init \
    && rm -rf /var/lib/apt/lists/*

# Security: Create non-root user
RUN groupadd -g 1001 nodejs && \
    useradd -r -u 1001 -g nodejs nodejs

# Stage 2: Dependencies
FROM base AS deps
WORKDIR /app

# Security: Copy package files first for better layer caching
COPY package*.json ./
COPY tsconfig*.json ./

# Install dependencies with security audit
RUN npm ci --only=production --audit --fund=false && \
    npm audit --audit-level=moderate && \
    npm cache clean --force

# Stage 3: Build
FROM base AS builder
WORKDIR /app

# Copy source code and dependencies
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build application
RUN npm run build && \
    npm prune --production

# Stage 4: Production Runtime
FROM base AS runtime
WORKDIR /app

# Security: Set proper permissions
RUN chown -R nodejs:nodejs /app

# Copy built application and dependencies
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/package*.json ./

# Security: Switch to non-root user
USER nodejs

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node dist/health-check.js || exit 1

# Security: Use dumb-init for proper signal handling
ENTRYPOINT ["dumb-init", "--"]

# Expose port
EXPOSE 3000

# Start application
CMD ["node", "dist/index.js"]
