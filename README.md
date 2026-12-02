# GARANTÍA360 🛡️🇨🇴

**GARANTÍA360** es una plataforma SaaS integral de nivel empresarial desarrollada para el mercado colombiano, diseñada para centralizar la gestión de productos, el cumplimiento normativo de garantías bajo la **Ley 1480 de 2011 (Estatuto del Consumidor)**, la bóveda privada de facturas y documentos bajo la **Ley 1581 de 2012 (Protección de Datos)**, mantenimientos preventivos, solicitudes de soporte técnico y trazabilidad de reparaciones posventa.

---

## 🏗️ Arquitectura del Sistema

El sistema implementa una arquitectura **Full-Stack Modular** robusta y segura:

- **Frontend (SPA)**: 
  - **Framework**: React 19 con TypeScript y Vite.
  - **Enrutamiento**: React Router v7 con rutas protegidas por roles y autenticación.
  - **Estado y Caché**: TanStack React Query para sincronización de datos con la API REST.
  - **Estilos y Componentes**: Tailwind CSS v4, Lucide React para iconografía y componentes accesibles.
- **Backend (API REST)**:
  - **Servidor**: Express sobre Node.js 22 (aprovechando el soporte nativo de TypeScript / strip-types).
  - **Seguridad**: Helmet con CSP estricta, limitadores de tasa (`express-rate-limit`), validación estricta con Zod compartida entre cliente y servidor, y sanitización de entradas.
  - **Autenticación**: Firebase Authentication (cliente) + verificación de tokens Bearer con Firebase Admin SDK (`server/middlewares/authenticate.ts`).
- **Base de Datos y Persistencia**:
  - **ORM**: Drizzle ORM conectada a **Cloud SQL PostgreSQL** (con soporte para transacciones ACID, aislamiento multi-inquilino y registro de auditoría inmutable).
  - **Almacenamiento de Documentos**: Bóveda privada cifrada en Google Cloud Storage (`GCS_BUCKET_NAME`) o directorio privado local (`.private_storage/`) con validación estricta de firmas binarias para prevenir archivos ejecutables disfrazados y ataques XXE en XML de facturación electrónica.
- **Inteligencia Artificial Multimodal**:
  - **Escáner IA de Productos**: Integración opcional con `@google/genai` (`gemini-4-hydrogen`) para analizar fotografías de productos capturadas por cámara, validar autenticidad, extraer marca, modelo, número de serie, precio en COP y fecha de compra, autocompletando formularios y registrando eventos en auditoría.

---

## 🚀 Funcionalidades Principales

### 1. Gestión de Productos y Bóveda Privada
- **Registro por Consumidor**: Alta de electrodomésticos, tecnología, vehículos y bienes con número de serie, tienda de compra, valor en pesos colombianos (COP) y fecha de factura.
- **Venta Comercial**: Módulo para que los comercios aliados registren ventas directamente vinculando al consumidor final.
- **Bóveda de Documentos (Facturas, Pólizas, Manuales)**: Carga segura de comprobantes fiscales, facturas electrónicas XML/PDF e imágenes con control estricto de acceso por propietario y comercios autorizados.
- **Escaneo Inteligente por IA**: Captura fotográfica del producto o factura para autocompletado y validación automatizada mediante Gemini AI.

### 2. Garantías bajo Ley 1480 (Estatuto del Consumidor)
- **Cálculo Automático**: Seguimiento de la garantía legal (mínimo 1 año para bienes nuevos, garantías de fábrica o extendidas).
- **Extensión por Reparación**: Aplicación automática del artículo 9 de la Ley 1480 (suspensión del término de garantía durante el tiempo que el bien estuvo en taller y extensión por la misma garantía sobre la pieza reparada).
- **Ciclo de Vida**: Estados sincronizados (`VIGENTE`, `POR_VENCER`, `VENCIDA`, `SUSPENDIDA_EN_REPARACION`, `ANULADA`).

### 3. Mantenimientos Preventivos
- **Programación Inteligente**: Recordatorios automáticos calculados a partir de la categoría del producto (ej. aire acondicionado cada 6 meses, vehículos cada 5,000 km).
- **Semáforos de Estado**: Clasificación dinámica en `AL_DIA`, `PROXIMO` (ventana de 30 días), `VENCIDO` y `SIN_PROXIMO`.

### 4. Soporte Técnico, PQR y Reparaciones
- **Radicación de Tickets**: Solicitudes por garantía, daño accidental, mantenimiento correctivo o devolución.
- **Asignación a Centros de Servicio**: Derivación a talleres autorizados que operan con estado verificado (`ACTIVA`).
- **Taller y Órdenes de Reparación**: Registro de diagnósticos, repuestos utilizados, costos en COP y transición de estados (`RADICADA` ➔ `EN_REVISION` ➔ `DIAGNOSTICADA` ➔ `EN_REPARACION` ➔ `LISTA_PARA_ENTREGA` ➔ `CERRADA`).

### 5. Control de Roles y Gobernanza (RBAC)
- **CONSUMIDOR**: Propietario de bienes, facturas y solicitudes.
- **COMERCIO**: Establecimientos aliados que registran ventas y otorgan autorizaciones.
- **CENTRO_SERVICIO**: Talleres técnicos que gestionan diagnósticos y reparaciones.
- **ADMIN**: Gobernanza global de la plataforma, aprobación/suspensión de comercios y talleres, mantenimiento de categorías con intervalos de mantenimiento y revisión de registros de auditoría inmutables (`audit_logs`).

---

## ⚙️ Variables de Entorno

Configura las siguientes variables en `.env` (desarrollo) o en los secretos de tu plataforma de despliegue (Cloud Run, Railway, Render, etc.):

```env
# Puerto HTTP del servidor
PORT="3000"

# Entorno de ejecución (development | production)
NODE_ENV="production"

# URL pública de la aplicación
APP_URL="https://tu-dominio.com"

# Conexión a PostgreSQL / Cloud SQL (Obligatorio)
SQL_HOST="tu-host-postgres"
SQL_USER="tu-usuario"
SQL_PASSWORD="tu-contraseña"
SQL_DB_NAME="garantia360_db"

# Firebase Authentication (Opcional si usas firebase-applet-config.json)
FIREBASE_PROJECT_ID="tu-proyecto-firebase"

# IA de Google Gemini (Opcional para escaneo fotográfico de productos)
GEMINI_API_KEY="tu-api-key-de-gemini"

# Almacenamiento privado de documentos (Google Cloud Storage)
GCS_BUCKET_NAME="tu-bucket-gcs-privado"
PRIVATE_STORAGE_DIR=".private_storage"

# Correo opcional para el administrador inicial
INITIAL_ADMIN_EMAIL="admin@garantia360.co"
```

---

## 🛠️ Ejecución y Pruebas Local

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar pruebas unitarias (50 pruebas exhaustivas de reglas, seguridad y RBAC)
npm run test:unit

# 3. Verificar tipos y linting
npm run lint

# 4. Iniciar servidor de desarrollo (Express + Vite middleware)
npm run dev

# 5. Compilar para producción y probar arranque en Node 22
npm run build
npm start
```

---

## 🛡️ Pruebas Unitarias y Seguridad

El repositorio incluye un conjunto riguroso de **50 pruebas unitarias** (`tests/unit/*.test.ts`) ejecutadas con el motor nativo de Node.js, cubriendo:
- Sanitización y validación de imágenes con IA.
- Control de acceso basado en roles (RBAC) y aislamiento multi-inquilino.
- Prevención de ataques de carga maliciosa (validación de firmas binarias PDF/JPG/PNG/XML).
- Máquinas de estado para garantías, mantenimientos y solicitudes de servicio.
- Aplicación estricta de la Ley 1480 en plazos de reparación.

---

## 📄 Licencia y Cumplimiento

Desarrollado bajo estrictos estándares de ciberseguridad, cifrado en tránsito y reposo, y cumplimiento de la normatividad de protección al consumidor y habeas data en Colombia.
