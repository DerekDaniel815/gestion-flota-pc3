import { loadStore } from '../services/storage.js';
import { fmtMoney, escapeHtml, labelEstado } from '../ui/format.js';
import { resumenHorasConductor } from '../services/validators.js';

export function renderReporte(container) {
  const store = loadStore();
  const hoy = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });

  const costosPorSede = {};
  for (const g of store.gastos) {
    const sede = g.sede || store.vehiculos.find((v) => v.id === g.vehiculoId)?.sede || 'Sin sede';
    costosPorSede[sede] = (costosPorSede[sede] || 0) + Number(g.costoAtribuible || 0);
  }

  const kmPorVehiculo = store.vehiculos.map((v) => {
    const viajes = store.viajes.filter((j) => j.vehiculoId === v.id && j.odometroRetorno != null);
    const km = viajes.reduce(
      (a, j) => a + (Number(j.odometroRetorno) - Number(j.odometroSalida)),
      0,
    );
    return { placa: v.placa, sede: v.sede, km, estado: v.estado };
  });

  let horasTotales = 0;
  for (const rec of store.recorridos) {
    const h = resumenHorasConductor(rec);
    horasTotales += Object.values(h).reduce((a, r) => a + r.horasTrabajo, 0);
  }

  container.innerHTML = `
    <section class="panel">
      <header class="panel__head no-print">
        <div>
          <h1>Reporte de cierre</h1>
          <p class="panel__lead">Vista imprimible generada con hoja LESS compilada.</p>
        </div>
        <div class="actions-bar">
          <button type="button" class="btn btn-primary" id="btn-imprimir">Imprimir / PDF</button>
        </div>
      </header>

      <article class="reporte-cierre" id="reporte-cierre">
        <header class="reporte-cierre__header">
          <div>
            <p class="reporte-cierre__brand">FlotaOperativa</p>
            <h1>Reporte de cierre de flota</h1>
            <p>Periodo demo · Generado ${escapeHtml(hoy)} (America/Lima)</p>
          </div>
          <div class="reporte-cierre__meta">
            <p>Rol simulado: <strong>${escapeHtml(store.rolActual)}</strong></p>
            <p>Vehículos: ${store.vehiculos.length} · Viajes: ${store.viajes.length}</p>
          </div>
        </header>

        <section class="reporte-cierre__section">
          <h2>Resumen operativo</h2>
          <div class="reporte-cierre__kpis">
            <div><span>Horas trabajo</span><strong>${horasTotales.toFixed(2)}</strong></div>
            <div><span>Costos atribuibles</span><strong>${fmtMoney(Object.values(costosPorSede).reduce((a, b) => a + b, 0))}</strong></div>
            <div><span>Reservas</span><strong>${store.reservas.length}</strong></div>
            <div><span>Inmovilizados</span><strong>${store.mantenimientos.filter((m) => m.estado === 'inmovilizado').length}</strong></div>
          </div>
        </section>

        <section class="reporte-cierre__section">
          <h2>Costos por sede</h2>
          <table>
            <thead><tr><th>Sede</th><th>Costo atribuible</th></tr></thead>
            <tbody>
              ${Object.entries(costosPorSede)
                .map(([sede, monto]) => `<tr><td>${escapeHtml(sede)}</td><td>${fmtMoney(monto)}</td></tr>`)
                .join('')}
            </tbody>
          </table>
        </section>

        <section class="reporte-cierre__section">
          <h2>Kilómetros por vehículo</h2>
          <table>
            <thead><tr><th>Placa</th><th>Sede</th><th>Km cerrados</th><th>Estado</th></tr></thead>
            <tbody>
              ${kmPorVehiculo
                .map(
                  (r) =>
                    `<tr><td>${escapeHtml(r.placa)}</td><td>${escapeHtml(r.sede)}</td><td>${r.km}</td><td>${labelEstado(r.estado)}</td></tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </section>

        <section class="reporte-cierre__section">
          <h2>Gastos observados</h2>
          <table>
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Importe</th><th>Estado</th><th>Faltantes</th></tr></thead>
            <tbody>
              ${store.gastos
                .map(
                  (g) => `
                <tr>
                  <td>${escapeHtml(g.fecha)}</td>
                  <td>${escapeHtml(g.tipo)}</td>
                  <td>${fmtMoney(g.importe)}</td>
                  <td>${labelEstado(g.estado)}</td>
                  <td>${(g.faltantes || []).map(escapeHtml).join('; ') || '—'}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </section>

        <footer class="reporte-cierre__footer">
          Documento de demostración PC3 — sin autenticación real. Auditoría local en localStorage.
        </footer>
      </article>
    </section>
  `;

  container.querySelector('#btn-imprimir').addEventListener('click', () => {
    window.print();
  });
}
