import { loadStore } from '../services/storage.js';
import { fmtMoney, fmtDay, labelEstado, escapeHtml } from '../ui/format.js';
import { resumenHorasConductor } from '../services/validators.js';

function weekDates() {
  const now = new Date();
  const day = now.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + mondayOffset);
  monday.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

function enPeriodo(fecha, desde, hasta) {
  if (!fecha) return false;
  const dia = String(fecha).slice(0, 10);
  if (desde && dia < desde) return false;
  if (hasta && dia > hasta) return false;
  return true;
}

function metricas(store, filtro) {
  const { sede, desde, hasta } = filtro;
  const vehiculos = store.vehiculos.filter((v) => !sede || v.sede === sede);
  const vehIds = new Set(vehiculos.map((v) => v.id));

  // El filtro de sede y fechas aplica a gastos, viajes y km.
  const gastos = store.gastos.filter((g) => {
    if (!vehIds.has(g.vehiculoId)) return false;
    return enPeriodo(g.fecha, desde, hasta);
  });

  const viajes = store.viajes.filter((v) => {
    if (!vehIds.has(v.vehiculoId)) return false;
    return enPeriodo(v.ocurridoSalida || v.programadoSalida, desde, hasta);
  });
  const viajeIds = new Set(viajes.map((v) => v.id));
  const kmTotal = viajes.reduce((acc, v) => {
    if (v.odometroRetorno != null && v.odometroSalida != null) {
      return acc + (Number(v.odometroRetorno) - Number(v.odometroSalida));
    }
    return acc;
  }, 0);

  let horas = 0;
  for (const rec of store.recorridos) {
    if (!viajeIds.has(rec.viajeId)) continue;
    const res = resumenHorasConductor(rec);
    horas += Object.values(res).reduce((a, r) => a + r.horasTrabajo, 0);
  }

  const gastoRegistrado = gastos.reduce((a, g) => a + Number(g.importe || 0), 0);
  // El duplicado entra al registrado, pero su costo atribuible es 0.
  const costos = gastos.reduce((a, g) => a + Number(g.costoAtribuible || 0), 0);
  const medidos = gastos.filter((g) => g.tipo === 'combustible' && g.rendimientoCalculado != null);
  const rendimiento = medidos.length
    ? +(medidos.reduce((a, g) => a + Number(g.rendimientoCalculado), 0) / medidos.length).toFixed(2)
    : null;

  const disponibles = vehiculos.filter((v) => v.estado === 'disponible').length;

  return {
    disponibles,
    totalVeh: vehiculos.length,
    kmTotal,
    horas: +horas.toFixed(2),
    gastoRegistrado,
    costos,
    rendimiento,
    vehiculos,
    gastos,
    viajes,
  };
}

export function renderTablero(container) {
  const store = loadStore();
  const sedes = [...new Set(store.vehiculos.map((v) => v.sede))];
  const week = weekDates();

  container.innerHTML = `
    <section class="panel panel--tablero">
      <header class="panel__head">
        <div>
          <h1>Tablero operativo</h1>
          <p class="panel__lead">Disponibilidad, kilómetros, horas, rendimiento y costos con drill-down.</p>
        </div>
        <form class="filters filters--flex" id="filtros-tablero">
          <label>Sede
            <select name="sede" class="form-select form-select-sm">
              <option value="">Todas</option>
              ${sedes.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
            </select>
          </label>
          <label>Desde
            <input type="date" name="desde" class="form-control form-control-sm" />
          </label>
          <label>Hasta
            <input type="date" name="hasta" class="form-control form-control-sm" />
          </label>
          <button type="submit" class="btn btn-primary btn-sm">Aplicar</button>
        </form>
      </header>

      <div class="kpi-grid" id="kpi-grid"></div>

      <div class="tablero-layout">
        <article class="panel-card" id="drill-vehiculos"></article>
        <article class="panel-card calendario-wrap">
          <h2>Calendario semanal de reservas</h2>
          <div class="calendario-grid" id="calendario-grid"></div>
          <div class="calendario-agenda" id="calendario-agenda" hidden></div>
        </article>
      </div>

      <article class="panel-card">
        <h2>Trazabilidad (quién / cuándo / por qué)</h2>
        <div class="table-responsive">
          <table class="table table-sm align-middle">
            <thead>
              <tr><th>Cuándo</th><th>Rol</th><th>Acción</th><th>Entidad</th><th>Por qué</th></tr>
            </thead>
            <tbody>
              ${store.auditoria
                .slice(0, 12)
                .map(
                  (a) => `
                <tr>
                  <td>${escapeHtml(new Date(a.cuando).toLocaleString('es-PE', { timeZone: 'America/Lima' }))}</td>
                  <td><span class="badge-estado badge-estado--info">${escapeHtml(a.rol)}</span></td>
                  <td>${escapeHtml(a.accion)}</td>
                  <td>${escapeHtml(a.entidad)} · ${escapeHtml(a.entidadId)}</td>
                  <td>${escapeHtml(a.porQue)}</td>
                </tr>`,
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  `;

  const pintar = () => {
    const form = container.querySelector('#filtros-tablero');
    const fd = new FormData(form);
    const filtro = {
      sede: fd.get('sede') || '',
      desde: fd.get('desde') || '',
      hasta: fd.get('hasta') || '',
    };
    const m = metricas(store, filtro);
    container.querySelector('#kpi-grid').innerHTML = `
      <div class="kpi"><span class="kpi__label">Disponibles</span><strong>${m.disponibles}/${m.totalVeh}</strong></div>
      <div class="kpi"><span class="kpi__label">Km periodo</span><strong>${m.kmTotal}</strong></div>
      <div class="kpi"><span class="kpi__label">Horas trabajo</span><strong>${m.horas}</strong></div>
      <div class="kpi"><span class="kpi__label">Rendimiento prom.</span><strong>${m.rendimiento ?? 'pendiente'} ${m.rendimiento ? 'km/L' : ''}</strong></div>
      <div class="kpi"><span class="kpi__label">Gasto registrado</span><strong>${fmtMoney(m.gastoRegistrado)}</strong></div>
      <div class="kpi"><span class="kpi__label">Costo atribuible</span><strong>${fmtMoney(m.costos)}</strong></div>
    `;

    container.querySelector('#drill-vehiculos').innerHTML = `
      <h2>Por vehículo</h2>
      <div class="table-responsive">
        <table class="table table-sm">
          <thead><tr><th>Placa</th><th>Sede</th><th>Estado</th><th>Odómetro</th><th>Rend.</th><th>Detalle</th></tr></thead>
          <tbody>
            ${m.vehiculos
              .map(
                (v) => `
              <tr>
                <td>${escapeHtml(v.placa)}</td>
                <td>${escapeHtml(v.sede)}</td>
                <td><span class="badge-estado badge-estado--${escapeHtml(v.estado)}">${labelEstado(v.estado)}</span></td>
                <td>${v.odometro}</td>
                <td>${v.rendimientoKmL ?? 'pendiente'}</td>
                <td><button type="button" class="btn btn-link btn-sm p-0" data-drill="${v.id}">Ver</button></td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div id="drill-detail" class="drill-detail" hidden></div>
    `;

    const dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
    const ahora = new Date();
    const hoy = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-${String(ahora.getDate()).padStart(2, '0')}`;
    const placas = new Set(m.vehiculos.map((v) => v.id));
    const cal = container.querySelector('#calendario-grid');
    cal.innerHTML = week
      .map((fecha, i) => {
        const [, mes, dia] = fecha.split('-');
        const items = store.reservas.filter((r) => r.fecha === fecha && placas.has(r.vehiculoId));
        return `
          <div class="cal-day${fecha === hoy ? ' is-today' : ''}">
            <header><span>${dias[i]}</span><strong>${dia}</strong><small>${meses[Number(mes) - 1]}</small></header>
            <ul>
              ${items
                .map(
                  (r) => `
                <li class="cal-item estado-viaje--${escapeHtml(r.estado)}">
                  <span>${escapeHtml(r.horaInicio)}–${escapeHtml(r.horaFin)}</span>
                  <strong>${escapeHtml(store.vehiculos.find((v) => v.id === r.vehiculoId)?.placa || 's/v')}</strong>
                  <em>${escapeHtml(r.destino)}</em>
                </li>`,
                )
                .join('') || '<li class="cal-empty">Sin reservas</li>'}
            </ul>
          </div>`;
      })
      .join('');

    const agenda = container.querySelector('#calendario-agenda');
    agenda.innerHTML = `
      <ol class="agenda-list">
        ${store.reservas
          .filter((r) => week.includes(r.fecha) && placas.has(r.vehiculoId))
          .sort((a, b) => `${a.fecha}${a.horaInicio}`.localeCompare(`${b.fecha}${b.horaInicio}`))
          .map(
            (r) => `
          <li>
            <time>${fmtDay(r.fecha)} · ${escapeHtml(r.horaInicio)}</time>
            <strong>${escapeHtml(r.destino)}</strong>
            <span class="badge-estado badge-estado--${escapeHtml(r.estado)}">${labelEstado(r.estado)}</span>
          </li>`,
          )
          .join('')}
      </ol>
    `;

    container.querySelectorAll('[data-drill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-drill');
        const v = store.vehiculos.find((x) => x.id === id);
        const g = store.gastos.filter((x) => x.vehiculoId === id);
        const registrado = g.reduce((a, x) => a + Number(x.importe || 0), 0);
        const atribuible = g.reduce((a, x) => a + Number(x.costoAtribuible || 0), 0);
        const medidos = g.filter((x) => x.tipo === 'combustible' && x.rendimientoCalculado != null);
        const rend = medidos.length
          ? `${(medidos.reduce((a, x) => a + Number(x.rendimientoCalculado), 0) / medidos.length).toFixed(2)} km/L`
          : 'pendiente';
        const detail = container.querySelector('#drill-detail');
        detail.hidden = false;
        detail.innerHTML = `
          <h3>Detalle ${escapeHtml(v.placa)}</h3>
          <p>Sede ${escapeHtml(v.sede)} · Capacidad ${v.capacidad} · Combustible ${escapeHtml(v.combustibleTipo)}</p>
          <p>Gasto registrado ${fmtMoney(registrado)} · Costo atribuible ${fmtMoney(atribuible)} · Rendimiento ${rend}</p>
          <p>Gastos: ${g.length ? g.map((x) => `${x.tipo} ${fmtMoney(x.importe)} (${escapeHtml(x.estado)})`).join(', ') : 'ninguno'}</p>
        `;
      });
    });
  };

  container.querySelector('#filtros-tablero').addEventListener('submit', (e) => {
    e.preventDefault();
    pintar();
  });
  pintar();
}
