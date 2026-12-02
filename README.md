# GARANTÍA360

Plataforma SaaS para la gestión centralizada de productos, garantías (Ley 1480 de Colombia), bóveda privada de facturas, mantenimientos preventivos, solicitudes de servicio técnico y análisis inteligente de productos mediante fotografía.

## Arquitectura

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, React Router, TanStack Query.
- **Backend**: Express sobre Node.js 22 (`server.ts`), Drizzle ORM + PostgreSQL (`src/db/schema.ts`), Helmet, rate limiting y validación Zod compartida (`shared/`).
- **Autenticación**: Firebase Authentication (cliente) + verificación de tokens con Firebase Admin SDK (`server/middlewares/authenticate.ts`).
- **Almacenamiento privado**: Google Cloud Storage en producción (`GCS_BUCKET_NAME`) o almacenamiento privado local (`.private_storage/`).
- **Escaneo IA opcional**: Análisis multimodal de fotografías de productos en `POST /api/v1/products/analyze-image` usando `@google/genai` desde el servidor.

## Variables de entorno

Copia `.env.example` a `.env` para desarrollo local o configúralas como secretos en tu plataforma de despliegue (nunca subas `.env` al repositorio):

```bash
cp .env.example .env
```

Variables principales:
- `PORT`: Puerto HTTP (por defecto `3000`).
- `NODE_ENV`: `development` o `production`.
- `APP_URL`: URL pública de la aplicación.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: Conexión a PostgreSQL / Cloud SQL.
- `FIREBASE_PROJECT_ID`: Proyecto de Firebase (o usa `firebase-applet-config.json`).
- `GCS_BUCKET_NAME`: Bucket privado en Google Cloud Storage para producción (si se omite, usa `PRIVATE_STORAGE_DIR`).
- `GEMINI_API_KEY`: Opcional, habilita la validación y autocompletado con fotografía de producto.
- `INITIAL_ADMIN_EMAIL`: Correo opcional reservado para promoción inicial a administrador.

## Comandos locales

```bash
# Instalar dependencias
npm install

# Desarrollo (Express + Vite middleware en el puerto 3000)
npm run dev

# Verificación de tipos y pruebas unitarias
npm run lint
npm run test:unit

# Compilar frontend para producción y arrancar servidor Node 22
npm run build
npm start
```

## Subir a GitHub y desplegar

1. Inicializa el repositorio local (si aún no existe), confirma que `.env` y `.private_storage/` estén ignorados y realiza el primer commit:

```bash
git init
git branch -M main
git status
git add .
git commit -m "feat: GARANTIA360 listo para produccion"
```

2. Crea un repositorio vacío en GitHub y conecta el remoto:

```bash
git remote add origin https://github.com/<tu-usuario>/<tu-repositorio>.git
git push -u origin main
```

3. Cada `push` o `pull_request` hacia `main` ejecutará automáticamente el flujo de **GitHub Actions** (`.github/workflows/ci.yml`) con verificación de tipos, compatibilidad Node 22, pruebas unitarias y compilación `vite build`.

4. Para desplegar en producción (Cloud Run, Railway, Render o VPS con Node.js 22+):
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - Configura `NODE_ENV=production` y las variables de PostgreSQL, Firebase y opcionales de GCS/Gemini en el panel de secretos del proveedor.
