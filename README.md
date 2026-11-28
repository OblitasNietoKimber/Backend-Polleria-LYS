#  Pollería Leñas y Sabores — Backend & Frontend

Sistema web de gestión y pedidos para la Pollería Leñas y Sabores. 
Frontend en **React + Vite** y Backend/Base de Datos en **PostgreSQL administrado por InsForge**.

---

##  Credenciales de Prueba

Utiliza las siguientes cuentas para probar cada uno de los roles y permisos del sistema:

| Rol | Correo Electrónico | Contraseña | Módulos con Acceso |
| :--- | :--- | :--- | :--- |
| **Administrador** | `jacobo31_288@stmng.lat` | `q1234567` | Dashboard, Mesas, Cocina, Caja y Perfil |
| **Caja** | `yaxal97750@ensproxy.com` | `c1234567` | Módulo de Cobros / Caja y Perfil |
| **Cocinero** | `ratenox394@iconcubic.com` | `prueba123` | Panel de Pedidos en Cocina y Perfil |
| **Mesero** | `majimer746@goldlicai.com` | `m1234567` | Toma de Pedidos en Mesas y Perfil |
| **Cliente / Usuario** | `xisep41755@nbasweeps.com` | `u1234567` | Catálogo, Carrito, Checkout, Mis Pedidos y Perfil |

* **Despliegue en producción:** [https://back-polleria-lys.vercel.app](https://backend-polleria-lys-apf3.vercel.app/mesas)

---

## Tarjeta de prueba para Stripe Checkout

En el modo de prueba de Stripe, elige **Tarjeta** en el checkout e ingresa estos datos para simular un pago.

- **Visa:** `4242 4242 4242 4242`
- **Vencimiento:** `12/34` o cualquier fecha futura
- **CVC:** `123` o cualquier código de tres dígitos
- **Titular:** `Cliente de Prueba`

[Documentación oficial de tarjetas de prueba de Stripe](https://docs.stripe.com/testing#cards)

### Cobro con tarjeta en el servidor

La clave secreta de Stripe (`sk_...`) no se configura en el frontend: toda variable `VITE_*` queda visible en el navegador. El cobro lo realiza la Edge Function `insforge/functions/stripe-charge.ts`, que lee la clave del secreto `STRIPE_SECRET_KEY` de InsForge y solo acepta usuarios autenticados.

Para instalarla en el proyecto de InsForge:

```bash
npx -y @insforge/cli secrets add STRIPE_SECRET_KEY sk_test_...
npx -y @insforge/cli functions deploy stripe-charge --file insforge/functions/stripe-charge.ts --name "Cobro con tarjeta" --description "Crea el PaymentIntent de Stripe en PEN"
```

Después, elimina `VITE_STRIPE_SECRET_KEY` de `.env.local` y de las variables de entorno de Vercel, y vuelve a desplegar el frontend.

---
##  Instrucciones para Ejecutar el Proyecto

### 1. Variables de Entorno
Copia el archivo de ejemplo para generar tu archivo de configuración local:

```bash
cp Front-Polleria-LYS-main/.env.example Front-Polleria-LYS-main/.env.local
```

### 2. Instalación y Ejecución
Desde la raíz del repositorio, entra al frontend y levanta el entorno:

```bash
# Entrar a la carpeta del frontend
cd Front-Polleria-LYS-main

# Instalar dependencias
npm install

# Iniciar servidor de desarrollo
npm run dev
```

La aplicación abrirá en: **`http://localhost:5173`**

---

##  Pruebas y Construcción

Dentro de la carpeta `Front-Polleria-LYS-main`, puedes ejecutar:

```bash
# Correr las pruebas unitarias y de integración (Vitest)
npm test

# Compilar bundle de producción
npm run build

# Validar reglas de estilo y código
npm run lint
```
