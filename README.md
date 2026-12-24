<div align="center">

# Pollería Leñas y Sabores (LYS)

**Sistema web full-stack de gestión operativa, salón, cocina, caja y pedidos en línea con actualizaciones en tiempo real.**

[![Demo en vivo](https://img.shields.io/badge/Demo%20en%20vivo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://backend-polleria-lys-apf3.vercel.app/)

<br/>

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-InsForge%20BaaS-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Realtime & RLS](https://img.shields.io/badge/Realtime-Row%20Level%20Security-10B981?style=flat-square)](migrations/realtime/)
[![Stripe](https://img.shields.io/badge/Stripe-Checkout%20(Test)-635BFF?style=flat-square&logo=stripe&logoColor=white)](https://stripe.com/)
[![ECharts](https://img.shields.io/badge/Apache%20ECharts-6-AA344D?style=flat-square&logo=apacheecharts&logoColor=white)](https://echarts.apache.org/)
[![Leaflet](https://img.shields.io/badge/Leaflet-Maps-199900?style=flat-square&logo=leaflet&logoColor=white)](https://leafletjs.com/)
[![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Playwright-E2E-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev/)

[Acerca del proyecto](#acerca-del-proyecto) · [Módulos y Roles](#módulos-y-roles) · [Arquitectura](#arquitectura) · [Inicio Rápido](#inicio-rápido) · [Pruebas](#pruebas-y-calidad) · [Documentación](#documentación)

</div>

---

## Acerca del proyecto

**Pollería Leñas y Sabores (LYS)** es una aplicación web diseñada para digitalizar todo el flujo operativo de una pollería/restaurante: desde pedidos en línea con carrito, mapa de entrega y pago con Stripe Checkout, hasta la operación interna en salón (mesas y comandas), preparación en cocina con notificaciones en tiempo real, cobro en caja, inventario compartido y analítica administrativa.

> [!NOTE]
> **Entorno de demostración:** El despliegue público depende de una instancia BaaS en InsForge (PostgreSQL + Auth + Realtime) configurada para el entorno académico. Para ejecutarlo de forma independiente, puedes levantar tu propia instancia siguiendo la sección de [Inicio rápido](#inicio-rápido).

---

## Módulos y roles

El sistema implementa control de acceso basado en roles (**RBAC**) respaldado por políticas **Row Level Security (RLS)** en PostgreSQL:

| Rol | Módulos y responsabilidades |
| :--- | :--- |
| **Administrador** | Dashboard analítico (ECharts), gestión de carta y disponibilidad, inventario compartido, mesas, cocina, caja y perfil. |
| **Mesero** | Mapa operativo de mesas, reservas, registro de comandas principales/adicionales, anulación controlada y liberación de mesas. |
| **Cocinero** | Panel de cocina en tiempo real (eventos Realtime) para seguimiento de preparación y despacho/entrega de pedidos. |
| **Caja** | Resumen operativo de caja, registro de cobros, validación de pagos y cierre de atenciones. |
| **Cliente** | Exploración de carta completa por categorías, carrito, mapa de ubicación (Leaflet), checkout con Stripe y seguimiento de pedidos. |

---

## Arquitectura

```mermaid
flowchart LR
    subgraph Client["Frontend (React 19 + Vite 8)"]
        SPA["Vistas por Rol\n(Cliente · Mesero · Cocina · Caja · Admin)"]
        VIZ["ECharts (Dashboard) · Leaflet (Mapas)"]
    end

    subgraph BaaS["Backend BaaS (InsForge / PostgreSQL)"]
        AUTH["Auth + RBAC"]
        DB[("PostgreSQL + Políticas RLS")]
        RT["Realtime (Eventos Mesas / Cocina / Caja)"]
    end

    subgraph Payments["Pagos"]
        STRIPE["Stripe Checkout (Modo Test)"]
    end

    SPA -- "@insforge/sdk (HTTPS)" --> AUTH
    AUTH --> DB
    RT -. "Suscripción por eventos" .-> SPA
    SPA -- "Flujo de pago" --> STRIPE
```

---

## Estructura del proyecto

```text
Backend-Polleria-LYS/
├── Front-Polleria-LYS-main/   # Aplicación React 19 + Vite 8, pruebas Vitest y Playwright E2E
├── insforge/migrations/       # Migraciones base de esquema, roles, permisos y carta (001–034)
├── migrations/                # Migraciones evolutivas: caja, cocina, atenciones, inventario, Realtime y RLS
├── scripts/                   # Scripts de aplicación de migraciones, configuración y verificación SQL
└── docs/                      # Documentación funcional por módulo y credenciales de demostración
```

---

## Inicio rápido

### 1. Requisitos previos

- **Node.js** `20+` (incluye `npm`)
- Proyecto configurado en **[InsForge](https://insforge.dev)** (PostgreSQL + Auth + Realtime)
- Claves de prueba de **Stripe** (opcional si solo pruebas flujos internos de salón/cocina/caja)

### 2. Clonar y configurar variables de entorno

```bash
git clone https://github.com/OblitasNietoKimber/Backend-Polleria-LYS.git
cd Backend-Polleria-LYS
cp Front-Polleria-LYS-main/.env.example Front-Polleria-LYS-main/.env.local
```

Edita `Front-Polleria-LYS-main/.env.local` (ignorado por Git) con tus credenciales:

| Variable | Descripción |
| :--- | :--- |
| `VITE_INSFORGE_BASE_URL` | URL base de tu proyecto InsForge |
| `VITE_INSFORGE_ANON_KEY` | Clave pública anónima del proyecto InsForge |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Clave pública de Stripe (`pk_test_...`) |
| `VITE_STRIPE_SECRET_KEY` | Clave de prueba de Stripe (`sk_test_...`, solo entorno local de evaluación) |

> **Cuentas de evaluación:** Si deseas probar el entorno demo académico, consulta [docs/CREDENCIALES-DEMO.md](docs/CREDENCIALES-DEMO.md).

### 3. Instalar dependencias y ejecutar

```bash
cd Front-Polleria-LYS-main
npm install
npm run dev
```

La aplicación estará disponible en **`http://localhost:5173`**.

---

## Pruebas y calidad

Desde `Front-Polleria-LYS-main/`:

```bash
# Pruebas unitarias y de integración (Vitest)
npm test

# Linter (ESLint) y build de producción
npm run lint
npm run build

# Pruebas de integración de lectura y seguridad
npm run test:security
npm run test:catalog-read
npm run test:caja-read
npm run test:cocina-read
npm run test:dashboard-read

# Pruebas End-to-End (Playwright)
npm run test:e2e
```

---

## Documentación

| Documento | Descripción |
| :--- | :--- |
| [Catálogo de productos](docs/catalogo-productos.md) · [Ampliación de carta](docs/ampliacion-carta.md) | Estructura de categorías, precios y disponibilidad de la carta. |
| [Pedidos de cliente](docs/pedidos-cliente.md) | Carrito, confirmación de pedido y seguimiento en línea. |
| [Mesas y pedidos de salón](docs/mesas-pedidos-salon.md) · [Flujo de atenciones](docs/flujo-atenciones-local.md) | Operación de meseros, reservas, comandas y concurrencia. |
| [Panel de cocina](docs/panel-cocina.md) · [Entrega en cocina](docs/entrega-cocina.md) | Gestión en tiempo real de preparación y entrega. |
| [Caja y pagos](docs/caja-pagos.md) | Registro de cobros, resumen de caja y cierre de atenciones. |
| [Dashboard administrativo](docs/dashboard-admin.md) · [Inventario compartido](docs/inventario-compartido.md) | Métricas con ECharts y control de stock compartido. |
| [Credenciales de demostración](docs/CREDENCIALES-DEMO.md) | Usuarios de prueba por rol y tarjeta de prueba de Stripe. |
