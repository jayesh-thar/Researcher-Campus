# Docker, Nginx & CI/CD Deployment Guide

This guide covers running **Researcher Campus** locally with Docker + Nginx, deploying on **Vercel + Render** (current setup), and optionally deploying containers to **AWS ECR + ECS**.

---

## 1. Do You *Need* AWS?

**No.** Your current **Vercel (frontend) + Render (backend) + MongoDB Atlas** setup already works without AWS.

- Keep **Vercel + Render** for free/low-cost production hosting.
- Use **Docker + Nginx** locally or on any VPS/cloud container platform (AWS ECS, Render Docker service, Fly.io, Railway, DigitalOcean).
- In `.github/workflows/ci.yml`, the **AWS ECR/ECS deploy job is gated** behind `vars.ENABLE_AWS_DEPLOY == 'true'`, so your CI pipeline stays green on GitHub even without AWS credentials.

---

## 2. Files Added

- `server/Dockerfile` — Multi-stage Node.js 20 Alpine build (compiles TypeScript, runs only production dependencies) + `/api/health` check.
- `server/.dockerignore` — Excludes `node_modules`, `dist`, `.env`, and tests.
- `client/Dockerfile` — Multi-stage Vite build served by `nginx:1.27-alpine`.
- `client/nginx.conf` — Gzip, security headers, 1-year caching for hashed `/assets/`, `/api/` reverse proxy to `http://server:5000/api/`, and React Router SPA fallback (`try_files $uri $uri/ /index.html`).
- `client/.dockerignore` — Excludes `node_modules`, `dist`, and `.env`.
- `docker-compose.yml` — Starts both `server` (port `5000`) and `client` (port `80` with Nginx).
- `.github/workflows/ci.yml` — Runs on every push/PR to `main`: install → TypeScript build → 25 automated tests → build Docker images → optional AWS ECR/ECS deploy.

---

## 3. Required Environment Variables (`server/.env`)

```env
NODE_ENV=production
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/researcher_campus
CLIENT_URL=https://researcher-campus.vercel.app
ALLOWED_ORIGINS=https://researcher-campus.vercel.app,https://your-custom-domain.com
JWT_SECRET=<random-string-at-least-32-chars>
JWT_REFRESH_SECRET=<different-random-string-at-least-32-chars>
ENCRYPTION_KEY=<64-hex-characters>
GEMINI_API_KEY=<your-google-ai-studio-key>
```

> **Important (Production Fail-Fast):** In `NODE_ENV=production`, the server **refuses to start** if `JWT_SECRET`, `JWT_REFRESH_SECRET`, or `ENCRYPTION_KEY` (64 hex chars) is missing.
>
> Generate a valid `ENCRYPTION_KEY` with:
>
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## 4. Run Locally with Docker Compose

```bash
docker compose up --build
```

- Frontend (Nginx): `http://localhost`
- Backend API (via Nginx proxy): `http://localhost/api/health`
- Backend API (direct): `http://localhost:5000/api/health`

Stop containers:

```bash
docker compose down
```

---

## 5. Vercel & Render Settings Checklist

### Render (`researcher-campus-server`)

- Set `NODE_ENV=production`
- Set `CLIENT_URL=https://researcher-campus.vercel.app`
- Set `ALLOWED_ORIGINS=https://researcher-campus.vercel.app` *(no wildcard `*.vercel.app` or `*.onrender.com` anymore)*
- Set `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `MONGODB_URI`, `GEMINI_API_KEY`
- After redeploying, log in once so your browser receives the `SameSite=None; Secure` refresh cookie.

### Vercel (`researcher-campus`)

- Set `VITE_API_URL=https://researcher-campus-server.onrender.com/api`
- No Dockerfile or Nginx needed on Vercel — Vercel serves the built Vite SPA directly.

---

## 6. Optional: Single All-in-One Image for Docker Hub (Share With Anyone)

If you want to publish **one single Docker image** (containing Nginx + built React `dist/` + compiled Express API `dist/`) so a friend can run everything with **one `docker run` command** and their own `.env`:

### How It Works

- Stage 1 builds the React frontend (`client/dist`).
- Stage 2 builds the Express backend (`server/dist`).
- Stage 3 uses `node:20-alpine` with `nginx` installed:
  - Copies `client/dist` into `/usr/share/nginx/html`
  - Copies `server/dist` + production `node_modules` into `/app`
  - Nginx serves `/` on port `80` and proxies `/api/*` to `http://127.0.0.1:5000`
  - A tiny startup script starts `node /app/dist/index.js &` and `nginx -g "daemon off;"`
- **Security note:** Never `COPY .env` into any Dockerfile. Pass secrets only at runtime via `--env-file`.

### Build, Tag & Push to Docker Hub

```bash
# 1. Log in to Docker Hub
docker login

# 2. Build (replace <username> with your Docker Hub username)
docker build -t <username>/researcher-campus:1.0.0 -t <username>/researcher-campus:latest -f Dockerfile.allinone .

# 3. Push to Docker Hub
docker push <username>/researcher-campus:1.0.0
docker push <username>/researcher-campus:latest
```

### How Your Friend Runs It (With Their Own `.env`)

1. They create a local `env.list` file with their own `MONGODB_URI`, `GEMINI_API_KEY`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `CLIENT_URL=http://localhost`, `ALLOWED_ORIGINS=http://localhost`.
2. Run:

   ```bash
   docker pull <username>/researcher-campus:latest
   docker run -d --name researcher-campus -p 80:80 --env-file env.list <username>/researcher-campus:latest
   ```

3. Open `http://localhost`.

### Useful Experiments to Learn Docker

```bash
docker ps                                  # See running containers
docker logs -f researcher-campus-server    # Watch live backend logs
docker exec -it researcher-campus-server sh # Inspect inside container
docker images                              # Compare image sizes (multi-stage savings)
docker compose down -v                     # Stop & clean up
```

---

## 7. Optional: Enable AWS ECR + ECS Deployment in GitHub Actions

Once you create an ECR repository and ECS service, add these in **GitHub → Settings → Secrets and variables → Actions**:

- **Secrets:** `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`
- **Variables:** `ENABLE_AWS_DEPLOY=true`, `AWS_REGION`, `ECS_CLUSTER`, `ECS_SERVICE`, `API_HEALTH_URL`
