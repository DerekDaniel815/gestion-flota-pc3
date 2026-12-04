# Gestión de Flota de Vehículos — PC3

Aplicación web responsiva de demostración para gestión de flota (vehículos, conductores, reservas, viajes, recorridos, gastos, mantenimiento y tablero).

## Stack

- HTML + CSS + JavaScript **vanilla** (sin React/Vue/Angular)
- Vite (dev server / bundler)
- Bootstrap 5 (una sola carga)
- Sass (`.scss`) para estados operativos, severidad y layout
- LESS (`.less`) para el reporte de cierre imprimible
- Persistencia en `localStorage` + botón **Restablecer demo**
- Rol simulado (sin autenticación real)

## Cómo iniciar

```bash
npm install
npm run less:build
npm run dev
```

Abre la URL que muestre Vite (por defecto `http://localhost:5173`).

### Compilar LESS

```bash
npm run less:build
# o en vigilancia:
npm run less:watch
```

Salida: `public/css/reporte-cierre.css` a partir de `src/less/reporte-cierre.less`.

## Caso demo sugerido

1. Tablero → revisar KPIs y calendario
2. Reservas → crear una reserva
3. Crear segunda reserva en conflicto → alternativas + reasignación
4. Viajes → despachar desde reserva aprobada
5. Recorridos / Gastos → tramos, odómetro y combustible
6. Mantenimiento → inmovilizar y ver bloqueo de reservas
7. Reporte → imprimir cierre

## Estructura de estilos

- `src/styles/_tokens.scss` — tokens
- `src/styles/_components.scss` — componentes (incl. personalización Bootstrap)
- `src/styles/_estados.scss` — estados operativos / alertas / viaje
- `src/styles/_layout.scss` — layout (Grid/Flex)
- `src/styles/_responsive.scss` — media queries
- `src/styles/_print.scss` — impresión
