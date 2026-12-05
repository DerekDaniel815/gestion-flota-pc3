/** Validaciones de negocio — flota */

export function solapaIntervalo(aIni, aFin, bIni, bFin) {
  return aIni < bFin && bIni < aFin;
}

export function reservaARango(reserva) {
  const ini = new Date(`${reserva.fecha}T${reserva.horaInicio}:00`);
  const fin = new Date(`${reserva.fecha}T${reserva.horaFin}:00`);
  return { ini, fin };
}

export function encontrarConflictos(store, candidata, excludeId = null) {
  const { ini, fin } = reservaARango(candidata);
  // Solo reservas vivas del mismo día.
  const activos = store.reservas.filter(
    (r) =>
      r.id !== excludeId &&
      ['pendiente', 'aprobada', 'en_curso'].includes(r.estado) &&
      r.fecha === candidata.fecha,
  );

  const conflictosVehiculo = [];
  const conflictosConductor = [];

  for (const r of activos) {
    const rango = reservaARango(r);
    if (!solapaIntervalo(ini, fin, rango.ini, rango.fin)) continue;
    if (candidata.vehiculoId && r.vehiculoId === candidata.vehiculoId) {
      conflictosVehiculo.push(r);
    }
    if (candidata.conductorId && r.conductorId === candidata.conductorId) {
      conflictosConductor.push(r);
    }
  }

  return { conflictosVehiculo, conflictosConductor };
}

export function vehiculoInmovilizado(store, vehiculoId) {
  return store.mantenimientos.some(
    (m) => m.vehiculoId === vehiculoId && m.bloqueaReservas && m.estado === 'inmovilizado',
  );
}

export function mantenimientoBloqueaFecha(store, vehiculoId, fecha) {
  if (vehiculoInmovilizado(store, vehiculoId)) return true;
  return store.mantenimientos.some(
    (m) =>
      m.vehiculoId === vehiculoId &&
      m.bloqueaReservas &&
      m.estado === 'programado' &&
      m.fechaProgramada &&
      m.fechaProgramada === fecha,
  );
}

export function alertasReserva(store, reserva) {
  const alertas = [];
  const veh = store.vehiculos.find((v) => v.id === reserva.vehiculoId);
  if (!veh) return alertas;

  if (reserva.pasajeros > veh.capacidad) {
    alertas.push({
      codigo: 'capacidad_excedida',
      severidad: 'alta',
      mensaje: `Pasajeros (${reserva.pasajeros}) superan capacidad (${veh.capacidad}).`,
    });
  } else if (reserva.pasajeros >= veh.capacidad - 1) {
    alertas.push({
      codigo: 'capacidad_cerca_limite',
      severidad: 'media',
      mensaje: `Capacidad casi al límite (${reserva.pasajeros}/${veh.capacidad}).`,
    });
  }

  if (mantenimientoBloqueaFecha(store, veh.id, reserva.fecha)) {
    alertas.push({
      codigo: 'vehiculo_inmovilizado',
      severidad: 'alta',
      mensaje: 'El vehículo está inmovilizado o tiene mantenimiento que bloquea esa fecha.',
    });
  }

  const conductor = store.conductores.find((c) => c.id === reserva.conductorId);
  if (conductor?.disponibilidad === 'no_disponible') {
    alertas.push({
      codigo: 'conductor_no_disponible',
      severidad: 'alta',
      mensaje: `${conductor.nombre} no está disponible.`,
    });
  }

  const kmRestantes = veh.proximoMantenimientoKm - veh.odometro;
  if (kmRestantes <= 1000) {
    alertas.push({
      codigo: 'mantenimiento_proximo',
      severidad: kmRestantes <= 500 ? 'alta' : 'media',
      mensaje: `Faltan ${kmRestantes} km para el próximo mantenimiento.`,
    });
  }

  return alertas;
}

export function alternativasDisponibles(store, candidata, excludeId = null) {
  const { ini, fin } = reservaARango(candidata);
  const vehiculos = store.vehiculos.filter((v) => {
    if (v.estado === 'mantenimiento') return false;
    if (mantenimientoBloqueaFecha(store, v.id, candidata.fecha)) return false;
    if (candidata.pasajeros > v.capacidad) return false;
    const ocupado = store.reservas.some((r) => {
      if (r.id === excludeId) return false;
      if (!['pendiente', 'aprobada', 'en_curso'].includes(r.estado)) return false;
      if (r.vehiculoId !== v.id || r.fecha !== candidata.fecha) return false;
      const rango = reservaARango(r);
      return solapaIntervalo(ini, fin, rango.ini, rango.fin);
    });
    return !ocupado;
  });

  const conductores = store.conductores.filter((c) => {
    if (c.disponibilidad === 'no_disponible') return false;
    const ocupado = store.reservas.some((r) => {
      if (r.id === excludeId) return false;
      if (!['pendiente', 'aprobada', 'en_curso'].includes(r.estado)) return false;
      if (r.conductorId !== c.id || r.fecha !== candidata.fecha) return false;
      const rango = reservaARango(r);
      return solapaIntervalo(ini, fin, rango.ini, rango.fin);
    });
    return !ocupado;
  });

  return { vehiculos, conductores };
}

export function validarCierreViaje({ odometroSalida, odometroRetorno, tramos = [] }) {
  const errores = [];
  const oSal = Number(odometroSalida);
  const oRet = Number(odometroRetorno);

  if (Number.isNaN(oSal) || Number.isNaN(oRet)) {
    errores.push('Indica odómetro de salida y de retorno (números válidos).');
    return errores;
  }
  if (oRet < oSal) {
    errores.push(
      `No se puede cerrar: odómetro final (${oRet}) es menor que el inicial (${oSal}). Corrige el odómetro de retorno.`,
    );
  }

  if (!tramos.length && oRet !== oSal) {
    errores.push(
      'No hay tramos registrados. No se puede conciliar la diferencia de odómetro hasta que el recorrido los tenga.',
    );
  }

  if (tramos.length) {
    const minTramo = Math.min(...tramos.map((t) => Number(t.odometroInicio)));
    const maxTramo = Math.max(...tramos.map((t) => Number(t.odometroFin)));
    if (oSal !== minTramo) {
      errores.push(
        `Odómetro de salida (${oSal}) no coincide con el inicio del primer tramo (${minTramo}). Corrige el tramo o el odómetro de salida.`,
      );
    }
    if (oRet !== maxTramo) {
      errores.push(
        `Odómetro de retorno (${oRet}) no cuadra con el último tramo (${maxTramo}). Corrige tramos o el odómetro de retorno.`,
      );
    }
    for (let i = 1; i < tramos.length; i += 1) {
      const prev = tramos[i - 1];
      const curr = tramos[i];
      if (Number(curr.odometroInicio) < Number(prev.odometroFin)) {
        errores.push(
          `Tramo ${i + 1}: odómetro inicio (${curr.odometroInicio}) es menor que el fin del tramo anterior (${prev.odometroFin}).`,
        );
      }
    }
    // El km del viaje tiene que ser la suma de los tramos.
    const kmTramos = tramos.reduce(
      (acc, t) => acc + (Number(t.odometroFin) - Number(t.odometroInicio)),
      0,
    );
    if (kmTramos !== oRet - oSal) {
      errores.push(
        `La diferencia de odómetro (${oRet - oSal} km) no coincide con la suma de los tramos (${kmTramos} km).`,
      );
    }
  }

  return errores;
}

export function alertaInterferenciaReservaPosterior(store, viaje, odometroRetorno, horaRetornoIso) {
  const posteriores = store.reservas.filter(
    (r) =>
      r.vehiculoId === viaje.vehiculoId &&
      ['pendiente', 'aprobada'].includes(r.estado) &&
      new Date(`${r.fecha}T${r.horaInicio}:00`) > new Date(horaRetornoIso || Date.now()),
  );
  if (!posteriores.length) return null;
  const next = posteriores.sort(
    (a, b) =>
      new Date(`${a.fecha}T${a.horaInicio}:00`) - new Date(`${b.fecha}T${b.horaInicio}:00`),
  )[0];
  const veh = store.vehiculos.find((v) => v.id === viaje.vehiculoId);
  const kmRestantesManto = veh ? veh.proximoMantenimientoKm - Number(odometroRetorno) : null;
  return {
    reserva: next,
    mensaje: `El retorno puede interferir con la reserva ${next.id} (${next.fecha} ${next.horaInicio}).`,
    kmRestantesManto,
  };
}

export function minutosEntre(horaInicio, horaFin) {
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFin.split(':').map(Number);
  let mins = hf * 60 + mf - (hi * 60 + mi);
  if (mins < 0) mins += 24 * 60;
  return mins;
}

export function resumenHorasConductor(recorrido) {
  const porConductor = {};
  for (const t of recorrido.tramos || []) {
    const id = t.conductorId || 'sin-asignar';
    if (!porConductor[id]) {
      porConductor[id] = { conduccionMin: 0, esperaMin: 0, descansoMin: 0, km: 0 };
    }
    const mins = minutosEntre(t.horaInicio, t.horaFin);
    const km = Number(t.odometroFin) - Number(t.odometroInicio);
    if (t.tipo === 'conduccion' || t.tipo === 'relevo_conduccion') {
      porConductor[id].conduccionMin += mins;
      porConductor[id].km += km;
    } else if (t.tipo === 'espera') {
      porConductor[id].esperaMin += mins;
    } else if (t.tipo === 'descanso') {
      porConductor[id].descansoMin += mins;
    }
  }
  for (const id of Object.keys(porConductor)) {
    const r = porConductor[id];
    // Trabajo = conducción + espera. El descanso queda aparte.
    r.horasTrabajoMin = r.conduccionMin + r.esperaMin;
    r.horasTrabajo = +(r.horasTrabajoMin / 60).toFixed(2);
    r.horasDescanso = +(r.descansoMin / 60).toFixed(2);
    r.km = +r.km.toFixed(1);
  }
  return porConductor;
}

export function detectarDuplicadosGasto(store, gasto) {
  return store.gastos.filter(
    (g) =>
      g.id !== gasto.id &&
      g.vehiculoId === gasto.vehiculoId &&
      g.tipo === gasto.tipo &&
      g.fecha === gasto.fecha &&
      Number(g.importe) === Number(gasto.importe) &&
      (g.comprobante && gasto.comprobante
        ? g.comprobante.replace(/-DUP$/, '') === gasto.comprobante.replace(/-DUP$/, '')
        : true),
  );
}
