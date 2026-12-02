[[00 - Ecosistema & Flujo Maestro]] | [[00 - TallerTrack MOC]]

# Backlog del Proyecto - TallerTrack

## Pendientes
- [ ] Independizar Admin Headquarters en subdominio propio (`admin.tallertrack.com`): separar el Control Plane HQ del dominio de tenants (estilo Cargatek), con routing y sesión aislada #arquitectura #hq @media ➔ [[Control HQ, Impersonacion y Marca Blanca]]
- [ ] Refinamiento y Maduración de Lógica Multi-Sucursal (Permisos por sucursal, traspaso de órdenes, aislamiento estricto de almacenes y filtros operativos granulares) #arquitectura #multisucursal @media ➔ [[El Concepto de Sucursal vs Organizacion]]
- [ ] Botón de cierre rápido en Toasts (Sonner closeButton): permitir descartar inmediatamente alertas y confirmaciones en mostrador y móvil mediante una '×' visible #frontend #ux @baja ➔ [[Design System Dirty Hands UX y Mobile PWA]]
- [ ] CI/CD y Separación de Entornos #devops @alta <!-- asana:1216816770799595 --> ➔ [[Pipeline CI-CD y Separacion de Entornos (Staging vs Prod)]]
- [ ] Monitoreo de Errores #devops @alta <!-- asana:1216814440802834 --> ➔ [[Monitoreo de Errores y Trazabilidad en Produccion]]
- [ ] Recuperación Ante Desastres (PITR) #devops @alta <!-- asana:1216816152285247 --> ➔ [[Politicas de Recuperacion ante Desastres (PITR)]]

## En Progreso
- [-] Notificaciones Automatizadas (Microservicio WhatsApp / Email) #integracion @baja <!-- asana:1216814440946290 --> ➔ [[Notificaciones Automatizadas via Microservicio (WhatsApp)]] & [[Pasarelas de Pago BNPL y Notificaciones Omnicanal]]
- [-] Cobertura de Pruebas Automatizadas #qa @alta <!-- asana:1216816770994447 --> ➔ [[Estrategia de Cobertura de Pruebas (Testing)]]

## Completado
- [x] Blindar RLS en Tablas de Caja (Activar RLS en caja_fondos, cuentas_bancarias, caja_turnos, caja_arqueos_denominaciones, caja_traspasos_fondos con políticas de tenant) #seguridad #rls @alta ➔ [[Aislamiento de Datos con Row Level Security (RLS)]]
- [x] Rediseño de Identidad Visual del Sidebar (Logotipo Corporativo Nítido estilo Cargatek/Hack Trucking, Isotipo en Colapso, Purga de Conmutador SaaS para Tenants y Condicional Multi-Sucursal para Talleres Únicos) #frontend #ux @alta ➔ [[Design System Dirty Hands UX y Mobile PWA]] & [[Estrategia de White-labeling (Marca Blanca)]]
- [x] Registro de Auditoría Forense y Operativa Universal (Audit Logs Enterprise) #seguridad #arquitectura @alta <!-- asana:1219960585234643 --> ➔ [[Auditoría de Cambios en Base de Datos]] & [[Auditoria Financiera y Logica de Cancelaciones]]
- [x] Control de Concurrencia (Race Conditions: Bloqueos Pesimistas, Versiones Optimistas e Idempotencia) #backend #arquitectura @media <!-- asana:1216814441016048 --> ➔ [[Control de Concurrencia (Race Conditions)]]
- [x] Módulo de Soporte Técnico Integrado (Control HQ, Impersonación, Kill-Switch, Suscripciones y Dominios White-Label) #frontend #arquitectura @alta <!-- asana:1216816152285021 --> ➔ [[Modulo de Soporte Tecnico Integrado en App]] & [[Control HQ, Impersonacion y Marca Blanca]]
- [x] Aislamiento a Nivel de Datos (RLS) #arquitectura @alta <!-- asana:1216816770900016 --> ➔ [[Aislamiento de Datos con Row Level Security (RLS)]] & [[Arquitectura Multi-Tenant Unificada y Auth SSR]]
- [x] Migración y Esquema Limpio #arquitectura @alta <!-- asana:1216816152155273 --> ➔ [[Migraciones de Esquema en Supabase (Clean Schema)]]
- [x] Autenticación Segura (Supabase Auth) #seguridad @alta <!-- asana:1216814132486944 --> ➔ [[Arquitectura Multi-Tenant Unificada y Auth SSR]] & [[Autenticacion y Role-Based Access Control (RBAC)]]
- [x] Matriz de Roles y Permisos (RBAC) #seguridad @alta <!-- asana:1216814132420424 --> ➔ [[Autenticacion y Role-Based Access Control (RBAC)]]
- [x] Soporte Multi-Sucursal (Pendiente en DB) #backend @alta <!-- asana:1216817669350773 --> ➔ [[El Concepto de Sucursal vs Organizacion]] & [[Estrategia de Multi-Tenancy (Data Isolation)]]
- [x] Directorio General de Clientes #frontend @alta <!-- asana:1216817669353790 --> ➔ [[Directorio de Clientes B2B2C]]
- [x] Expediente Clínico de Vehículos #frontend @alta <!-- asana:1216816770740632 --> ➔ [[El Expediente Clinico del Vehiculo (Historial)]] & [[Estructura Visual del Expediente Clinico del Auto]]
- [x] Catálogo de Servicios y Precios #frontend @alta <!-- asana:1216814132433994 --> ➔ [[Catalogo de Servicios, Tiempos y Refacciones]]
- [x] Flujo de Estados de la Orden de Trabajo (Kanban Dinámico) #frontend @alta <!-- asana:1216816152249033 --> ➔ [[El Kanban Dinamico de Ordenes de Trabajo]] & [[Flujo de la Orden de Trabajo (Work Order)]]
- [x] Checklist de Recepción Digital #frontend @alta <!-- asana:1216814440979904 --> ➔ [[Checklist de Recepcion Digital (Daños Previos)]] & [[SOP - Recepción Express en Patio y Órdenes de Trabajo]]
- [x] Control de Turnos de Caja Chica #finanzas @media <!-- asana:1216817669366527 --> ➔ [[Control de Turnos y Cierre de Caja Chica]]
- [x] Procesamiento de Transacciones y Cobros #finanzas @media <!-- asana:1216814440933971 --> ➔ [[Procesamiento de Cobros (Multi-Metodo)]] & [[Pasarelas de Pago BNPL y Notificaciones Omnicanal]]
- [x] Auditoría Financiera y Cancelaciones #finanzas @media <!-- asana:1216816770992187 --> ➔ [[Auditoria Financiera y Logica de Cancelaciones]]
- [x] Interfaz de Usuario Híbrida y Dashboard #frontend @media <!-- asana:1216817669286333 --> ➔ [[Diseno de Interfaz Hibrida (Movil para Taller, Desktop para Caja)]] & [[Design System Dirty Hands UX y Mobile PWA]]
- [x] Flujo Auto-Asistido de Configuración SaaS #frontend @media <!-- asana:1216817669366210 --> ➔ [[Onboarding Asistido vs Self-Serve para Mecanicos]]
- [x] Branding Consistente (White-labeling básico) #frontend @baja <!-- asana:1216814441029630 --> ➔ [[Estrategia de White-labeling (Marca Blanca)]]
- [x] Subdominios Nativos Multi-Tenant y Dominios Personalizados (SSO Cross-Subdomain, Portal Dedicado por Tenant e Infraestructura DNS) #arquitectura #multitenant @alta ➔ [[Control HQ, Impersonacion y Marca Blanca]] & [[Estrategia de White-labeling (Marca Blanca)]]
- [x] Módulo de Cotizaciones Formal (Refactorización) #backend @media <!-- asana:1216816152156071 --> ➔ [[Modulo de Cotizaciones Formal (Logica Backend)]] & [[SOP - Cotizador de Llantas 3 Niveles y Despacho WhatsApp]]
- [x] PWA Mobile & Responsive Bottom Navigation #frontend #pwa @alta ➔ [[Design System Dirty Hands UX y Mobile PWA]] & [[Fatiga de Pantalla y Botones de Alto Contraste (Dirty Hands UX)]]
- [x] Portal Público del Cliente (DVI & Aprobación en Línea) #frontend #clientes @alta ➔ [[Checklist de Recepcion Digital (Daños Previos)]] & [[SOP - Recepción Express en Patio y Órdenes de Trabajo]]
- [x] Buyouts & Refacciones sobre Pedido (AutoZone Comercial) #backend #inventario @media ➔ [[Catalogo de Servicios, Tiempos y Refacciones]]
- [x] Trabajos Diferidos (Deferred Work / Próxima Visita) #crm #frontend @media ➔ [[El Expediente Clinico del Vehiculo (Historial)]]
- [x] Integración Omnicanal y CRM Pipeline #crm #ventas @alta ➔ [[Pasarelas de Pago BNPL y Notificaciones Omnicanal]] & [[SOP - Sincronización Pipeline CRM a Kanban Taller]]

## Ideas y Mejoras a Futuro
- [ ] Aprovisionamiento Automatizado de Dominios Personalizados (Custom Domains con CNAME delegation y emisión SSL para clientes Enterprise) #infraestructura #whitelabel @baja ➔ [[Arquitectura de Subdominios y Modus Operandi Multi-Tenant]] & [[Estrategia de White-labeling (Marca Blanca)]]
- [ ] Toggle opcional para imprimir firmas físicas en Recibo de Pago (para Flotillas B2B y Crédito con altura real de firma) #finanzas #frontend @baja ➔ [[Control de Turnos y Cierre de Caja Chica]]
