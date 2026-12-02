FROM node:22-alpine

WORKDIR /app

# Instalar dependencias
COPY package.json package-lock.json* bun.lock* ./
RUN npm install

# Copiar código fuente
COPY . .

# Compilar frontend (Vite)
RUN npm run build

# Exponer puerto por defecto
EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

# Iniciar servidor Node.js 22 con strip-types
CMD ["node", "server.ts"]
