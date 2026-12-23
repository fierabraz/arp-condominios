import "server-only";
// FIN-COMP · Entrega D · Remuneraciones básicas, y REM-002 · Libro de remuneraciones.
// Ayllukuna no calcula liquidaciones: guarda los montos que informa el contador (por trabajador y
// mes, con su detalle de haberes y descuentos) y arma con ellos el libro del mes. Cada mes los carga
// como egresos «por pagar» del gasto común: sueldo líquido, imposiciones (Previred) e impuesto único
// por separado. Después se pagan y concilian como cualquier egreso.

import { db } from "@/lib/db";
import type { UsuarioActual } from "@/lib/auth";
import { registrarEn } from "@/lib/registro";
import { nombrePeriodo } from "@/lib/cobro";
import { rangoMes } from "@/lib/cierre";
import { exigirMesAbierto } from "@/lib/mes-cerrado";
import { montosDe, revisarLiquidacion, totalesLiquidacion, type DatosLiquidacion } from "@/lib/liquidaciones";
import { formatoMoneda } from "@/lib/formato";

type Autor = Pick<UsuarioActual, "id" | "nombre" | "administradoraId">;
type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export class ErrorRemuneracion extends Error {}

/** Último día del mes, a medianoche UTC: la fecha de los egresos y del bloqueo por mes cerrado. */
const finDeMes = (anio: number, mes: number) => new Date(rangoMes(anio, mes).hasta.toISOString().slice(0, 10) + "T00:00:00Z");

export async function cargarRemuneraciones(autor: Autor, periodoId: string) {
  const administradoraId = autor.administradoraId!;
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Periodo" WHERE id = ${periodoId} FOR UPDATE`;
    const p = await tx.periodo.findFirst({ where: { id: periodoId, administradoraId } });
    if (!p) throw new ErrorRemuneracion("Período no encontrado.");
    if (p.estado !== "ABIERTO") throw new ErrorRemuneracion(`${nombrePeriodo(p.anio, p.mes)} ya emitió sus avisos: las remuneraciones se cargan con el mes abierto.`);
    // REM-002: si el mes tiene liquidaciones en el libro, se cargan esas (también la de alguien que
    // ya se dio de baja ese mes); a quien no tenga, se le cargan los montos de referencia.
    const liquidaciones = await tx.liquidacionSueldo.findMany({ where: { periodoId, administradoraId } });
    const conLiquidacion = new Map(liquidaciones.map((l) => [l.trabajadorId, l]));
    const trabajadores = await tx.trabajador.findMany({
      where: { condominioId: p.condominioId, administradoraId, OR: [{ activo: true }, { id: { in: [...conLiquidacion.keys()] } }] },
      orderBy: { nombre: "asc" },
    });
    if (trabajadores.length === 0) throw new ErrorRemuneracion("No hay trabajadores activos registrados.");
    const ya = new Set((await tx.gasto.findMany({ where: { periodoId, trabajadorId: { not: null } }, select: { trabajadorId: true } })).map((g) => g.trabajadorId));
    const fecha = finDeMes(p.anio, p.mes);
    const mes = nombrePeriodo(p.anio, p.mes).toLowerCase();
    let cargados = 0;
    let desdeLibro = 0;
    let total = 0;
    for (const t of trabajadores.filter((t) => !ya.has(t.id))) {
      const base = { administradoraId, periodoId, tipo: "COMUN" as const, categoria: "Remuneraciones", fecha, estadoPago: "POR_PAGAR" as const, trabajadorId: t.id, proveedor: t.nombre };
      const l = conLiquidacion.get(t.id);
      const cargo = l?.cargo ?? t.cargo;
      const egresos: [string, number][] = [];
      if (l) {
        const tl = totalesLiquidacion(montosDe(l));
        egresos.push([`Sueldo líquido ${mes} · ${cargo}`, tl.liquido], [`Imposiciones (Previred) ${mes} · ${cargo}`, tl.previred], [`Impuesto único ${mes} · ${cargo}`, Number(l.impuestoUnico)]);
        desdeLibro++;
      } else {
        egresos.push([`Sueldo líquido ${mes} · ${cargo}`, Number(t.liquido)], [`Imposiciones ${mes} · ${cargo}`, Number(t.imposiciones)]);
      }
      for (const [descripcion, monto] of egresos.filter(([, m]) => m > 0)) {
        await tx.gasto.create({ data: { ...base, descripcion, monto } });
        total += monto;
      }
      cargados++;
    }
    if (cargados === 0) throw new ErrorRemuneracion(`Las remuneraciones de ${mes} ya estaban cargadas.`);
    await registrarEn(tx, {
      autor,
      accion: "Cargó las remuneraciones del mes",
      detalle: `${nombrePeriodo(p.anio, p.mes)}: ${cargados} trabajador(es) (${desdeLibro} desde el libro de remuneraciones), total ${total}. Quedan como egresos por pagar.`,
      condominioId: p.condominioId,
      entidad: "Periodo",
      entidadId: periodoId,
    });
    return { cargados, desdeLibro, total, omitidos: trabajadores.length - cargados };
  });
}

// ---------------------------------------------------------------------------
// REM-002 · Liquidaciones del libro

/** El período y el trabajador, de la misma comunidad y administradora, y que la liquidación aún se pueda cambiar. */
async function exigirEditable(tx: Tx, administradoraId: string, periodoId: string, trabajadorId: string) {
  await tx.$queryRaw`SELECT id FROM "Periodo" WHERE id = ${periodoId} FOR UPDATE`;
  const p = await tx.periodo.findFirst({ where: { id: periodoId, administradoraId } });
  if (!p) throw new ErrorRemuneracion("Mes no encontrado.");
  const t = await tx.trabajador.findFirst({ where: { id: trabajadorId, administradoraId, condominioId: p.condominioId } });
  if (!t) throw new ErrorRemuneracion("Trabajador no encontrado.");
  await exigirMesAbierto(tx, p.condominioId, finDeMes(p.anio, p.mes), "cambiar liquidaciones");
  const cargado = await tx.gasto.findFirst({ where: { periodoId, trabajadorId }, select: { id: true } });
  if (cargado) {
    throw new ErrorRemuneracion(
      `Las remuneraciones de ${t.nombre} en ${nombrePeriodo(p.anio, p.mes).toLowerCase()} ya se cargaron como egresos. Para corregir la liquidación, primero quita esos egresos (si no están pagados) en Gasto común.`,
    );
  }
  return { p, t };
}

function datosGuardar(d: DatosLiquidacion) {
  const t = totalesLiquidacion(d.montos);
  return { diasTrabajados: d.diasTrabajados, ...d.montos, totalImponible: t.totalImponible, totalHaberes: t.totalHaberes, totalDescuentos: t.totalDescuentos, liquido: t.liquido };
}

const resumen = (d: DatosLiquidacion, moneda?: string) => {
  const t = totalesLiquidacion(d.montos);
  return `haberes ${formatoMoneda(t.totalHaberes, moneda)}, descuentos ${formatoMoneda(t.totalDescuentos, moneda)}, líquido ${formatoMoneda(t.liquido, moneda)}`;
};

export async function guardarLiquidacion(
  autor: Autor,
  { periodoId, trabajadorId, datos, observaciones }: { periodoId: string; trabajadorId: string; datos: DatosLiquidacion; observaciones?: string | null },
) {
  const errores = revisarLiquidacion(datos);
  if (errores.length) throw new ErrorRemuneracion(errores.join(" "));
  const administradoraId = autor.administradoraId!;
  return db.$transaction(async (tx) => {
    const { p, t } = await exigirEditable(tx, administradoraId, periodoId, trabajadorId);
    const antes = await tx.liquidacionSueldo.findUnique({ where: { periodoId_trabajadorId: { periodoId, trabajadorId } } });
    const data = { ...datosGuardar(datos), observaciones: observaciones || null, actualizadoPor: autor.nombre };
    const l = antes
      ? await tx.liquidacionSueldo.update({ where: { id: antes.id }, data })
      : await tx.liquidacionSueldo.create({ data: { ...data, administradoraId, condominioId: p.condominioId, periodoId, trabajadorId, cargo: t.cargo, creadoPor: autor.nombre } });
    await registrarEn(tx, {
      autor,
      accion: antes ? "Corrigió una liquidación de sueldo" : "Registró una liquidación de sueldo",
      detalle: `${t.cargo}, ${nombrePeriodo(p.anio, p.mes)}: ${resumen(datos)}${antes ? ` (antes: líquido ${formatoMoneda(antes.liquido)})` : ""}`,
      condominioId: p.condominioId,
      entidad: "LiquidacionSueldo",
      entidadId: l.id,
    });
    return l;
  });
}

export async function borrarLiquidacion(autor: Autor, periodoId: string, trabajadorId: string) {
  const administradoraId = autor.administradoraId!;
  return db.$transaction(async (tx) => {
    const { p, t } = await exigirEditable(tx, administradoraId, periodoId, trabajadorId);
    const l = await tx.liquidacionSueldo.findUnique({ where: { periodoId_trabajadorId: { periodoId, trabajadorId } } });
    if (!l) throw new ErrorRemuneracion("La liquidación ya no existe.");
    await tx.liquidacionSueldo.delete({ where: { id: l.id } });
    await registrarEn(tx, {
      autor,
      accion: "Quitó una liquidación de sueldo",
      detalle: `${t.cargo}, ${nombrePeriodo(p.anio, p.mes)}: líquido ${formatoMoneda(l.liquido)}`,
      condominioId: p.condominioId,
      entidad: "LiquidacionSueldo",
      entidadId: l.id,
    });
  });
}

/** Carga todas las filas de la planilla del libro, o ninguna si alguna no se puede guardar. */
export async function importarLiquidaciones(autor: Autor, periodoId: string, filas: { trabajadorId: string; datos: DatosLiquidacion }[]) {
  for (const f of filas) {
    const e = revisarLiquidacion(f.datos);
    if (e.length) throw new ErrorRemuneracion(e.join(" "));
  }
  const administradoraId = autor.administradoraId!;
  return db.$transaction(async (tx) => {
    let nuevas = 0;
    let corregidas = 0;
    let condominioId = "";
    let periodo = "";
    for (const f of filas) {
      const { p, t } = await exigirEditable(tx, administradoraId, periodoId, f.trabajadorId);
      condominioId = p.condominioId;
      periodo = nombrePeriodo(p.anio, p.mes);
      const data = { ...datosGuardar(f.datos), actualizadoPor: autor.nombre };
      const antes = await tx.liquidacionSueldo.findUnique({ where: { periodoId_trabajadorId: { periodoId, trabajadorId: f.trabajadorId } }, select: { id: true } });
      if (antes) {
        await tx.liquidacionSueldo.update({ where: { id: antes.id }, data });
        corregidas++;
      } else {
        await tx.liquidacionSueldo.create({ data: { ...data, administradoraId, condominioId: p.condominioId, periodoId, trabajadorId: t.id, cargo: t.cargo, creadoPor: autor.nombre } });
        nuevas++;
      }
    }
    const total = filas.reduce((s, f) => s + totalesLiquidacion(f.datos.montos).liquido, 0);
    await registrarEn(tx, {
      autor,
      accion: "Cargó el libro de remuneraciones desde Excel",
      detalle: `${periodo}: ${nuevas} liquidación(es) nueva(s) y ${corregidas} corregida(s); líquido total ${formatoMoneda(total)}.`,
      condominioId,
      entidad: "Periodo",
      entidadId: periodoId,
    });
    return { nuevas, corregidas, total };
  });
}

// ---------------------------------------------------------------------------
// Lectura del libro

export type FilaLibro = {
  trabajadorId: string;
  nombre: string;
  rut: string | null;
  cargo: string;
  diasTrabajados: number;
  montos: ReturnType<typeof montosDe>;
  liquidacionId: string;
  observaciones: string | null;
};

/** El libro de un mes: período, comunidad, liquidaciones (por nombre) y quiénes no tienen. */
export async function libroDelMes(administradoraId: string, condominioId: string, periodoId: string) {
  const periodo = await db.periodo.findFirst({ where: { id: periodoId, condominioId, administradoraId }, select: { id: true, anio: true, mes: true, estado: true, mesCerradoEn: true } });
  if (!periodo) return null;
  const [condominio, liquidaciones, trabajadores, cargados] = await Promise.all([
    db.condominio.findFirstOrThrow({ where: { id: condominioId }, select: { nombre: true, direccion: true } }),
    db.liquidacionSueldo.findMany({ where: { periodoId, administradoraId }, include: { trabajador: { select: { nombre: true, rut: true } } } }),
    db.trabajador.findMany({ where: { condominioId, administradoraId }, select: { id: true, nombre: true, cargo: true, rut: true, activo: true }, orderBy: { nombre: "asc" } }),
    db.gasto.findMany({ where: { periodoId, trabajadorId: { not: null } }, select: { trabajadorId: true }, distinct: ["trabajadorId"] }),
  ]);
  const filas: FilaLibro[] = liquidaciones
    .map((l) => ({
      trabajadorId: l.trabajadorId,
      nombre: l.trabajador.nombre,
      rut: l.trabajador.rut,
      cargo: l.cargo,
      diasTrabajados: l.diasTrabajados,
      montos: montosDe(l),
      liquidacionId: l.id,
      observaciones: l.observaciones,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const con = new Set(filas.map((f) => f.trabajadorId));
  return {
    periodo,
    condominio,
    filas,
    sinLiquidacion: trabajadores.filter((t) => t.activo && !con.has(t.id)),
    // De baja y sin liquidación: por si se fue ese mes (finiquito) y hay que registrar su último sueldo.
    deBaja: trabajadores.filter((t) => !t.activo && !con.has(t.id)),
    cargados: new Set(cargados.map((g) => g.trabajadorId!)),
  };
}

