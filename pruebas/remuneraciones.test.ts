// FIN-COMP · Entrega D · Remuneraciones básicas (datos ficticios). Solo contra una base de PRUEBA.
import "dotenv/config";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
import { borrarLiquidacion, cargarRemuneraciones, ErrorRemuneracion, guardarLiquidacion, importarLiquidaciones, libroDelMes } from "../src/lib/remuneraciones-servicio";
import { MONTOS_EN_CERO } from "../src/lib/liquidaciones";
import { emitirPeriodo } from "../src/lib/cobro-servicio";

if (/neon\.tech|vercel/i.test(process.env.DATABASE_URL ?? "")) throw new Error("No se ejecuta contra Neon o Vercel.");

const creadas: string[] = [];
before(() => db.$connect());
after(async () => {
  for (const id of creadas) {
    await db.registroCambio.deleteMany({ where: { administradoraId: id } });
    await db.avisoCobro.deleteMany({ where: { administradoraId: id } });
    await db.gasto.deleteMany({ where: { administradoraId: id } });
    await db.liquidacionSueldo.deleteMany({ where: { administradoraId: id } });
    await db.trabajador.deleteMany({ where: { administradoraId: id } });
    await db.fondo.deleteMany({ where: { administradoraId: id } });
    await db.administradora.delete({ where: { id } });
  }
  await db.$disconnect();
});

test("carga sueldo e imposiciones de los activos una sola vez, solo con el mes abierto, y entran al prorrateo", async () => {
  const adm = await db.administradora.create({ data: { nombre: `Prueba remuneraciones ${Date.now()}` } });
  creadas.push(adm.id);
  const c = await db.condominio.create({ data: { administradoraId: adm.id, nombre: "Ficticia", direccion: "Calle 1", estado: "HABILITADA_FINANCIERA", porcentajeReserva: 0 } });
  await db.unidad.create({ data: { administradoraId: adm.id, condominioId: c.id, numero: "101", alicuota: 100 } });
  const base = { administradoraId: adm.id, condominioId: c.id, creadoPor: "Prueba" };
  await db.trabajador.create({ data: { ...base, nombre: "Conserje Ficticio", cargo: "Conserje", liquido: 650000, imposiciones: 180000 } });
  await db.trabajador.create({ data: { ...base, nombre: "Aseo Ficticio", cargo: "Aseo", liquido: 500000 } });
  await db.trabajador.create({ data: { ...base, nombre: "De Baja", cargo: "Jardín", liquido: 300000, activo: false } });
  await assert.rejects(db.trabajador.create({ data: { ...base, nombre: "X", cargo: "Y", liquido: 0 } })); // CHECK de la base
  const autor = { id: "a", nombre: "Administradora Ficticia", administradoraId: adm.id };
  const p = await db.periodo.create({ data: { administradoraId: adm.id, condominioId: c.id, anio: 2026, mes: 10 } });

  const r = await cargarRemuneraciones(autor, p.id);
  assert.equal(r.cargados, 2);
  assert.equal(r.total, 1330000);
  const gastos = await db.gasto.findMany({ where: { periodoId: p.id } });
  assert.equal(gastos.length, 3);
  assert.ok(gastos.every((g) => g.estadoPago === "POR_PAGAR" && g.categoria === "Remuneraciones" && g.fecha.toISOString().startsWith("2026-10-31")));
  await assert.rejects(cargarRemuneraciones(autor, p.id), (e: Error) => e instanceof ErrorRemuneracion && /ya estaban cargadas/.test(e.message));

  await emitirPeriodo(p.id, adm.id);
  const aviso = await db.avisoCobro.findFirstOrThrow({ where: { periodoId: p.id } });
  assert.equal(Number(aviso.gastoComun), 1330000);
  await assert.rejects(cargarRemuneraciones(autor, p.id), /mes abierto/);
});

test("REM-002: libro con liquidaciones del contador, carga de egresos desde el libro y bloqueos", async () => {
  const adm = await db.administradora.create({ data: { nombre: `Prueba libro ${Date.now()}` } });
  creadas.push(adm.id);
  const c = await db.condominio.create({ data: { administradoraId: adm.id, nombre: "Ficticia", direccion: "Calle 1", estado: "HABILITADA_FINANCIERA", porcentajeReserva: 0 } });
  await db.unidad.create({ data: { administradoraId: adm.id, condominioId: c.id, numero: "101", alicuota: 100 } });
  const base = { administradoraId: adm.id, condominioId: c.id, creadoPor: "Prueba" };
  const conserje = await db.trabajador.create({ data: { ...base, nombre: "Conserje Ficticio", cargo: "Conserje", liquido: 650000, imposiciones: 180000, rut: "12.345.678-5" } });
  const aseo = await db.trabajador.create({ data: { ...base, nombre: "Aseo Ficticia", cargo: "Aseo", liquido: 500000, imposiciones: 100000 } });
  const baja = await db.trabajador.create({ data: { ...base, nombre: "Jardinero Ficticio", cargo: "Jardín", liquido: 300000, activo: false } });
  const autor = { id: "a", nombre: "Administradora Ficticia", administradoraId: adm.id };
  const p = await db.periodo.create({ data: { administradoraId: adm.id, condominioId: c.id, anio: 2026, mes: 11 } });

  const montos = { ...MONTOS_EN_CERO, sueldoBase: 539000, gratificacion: 134750, colacion: 30000, afp: 79412, salud: 49963, seguroCesantia: 4283, impuestoUnico: 1500, aportesEmpleador: 35000 };
  // Líquido = 703750 − 135158 = 568592
  await assert.rejects(guardarLiquidacion(autor, { periodoId: p.id, trabajadorId: conserje.id, datos: { diasTrabajados: 30, montos, liquidoInformado: 568000 } }), /No cuadra/);
  await guardarLiquidacion(autor, { periodoId: p.id, trabajadorId: conserje.id, datos: { diasTrabajados: 30, montos, liquidoInformado: 568592 } });
  // Corregir reemplaza, no duplica.
  await guardarLiquidacion(autor, { periodoId: p.id, trabajadorId: conserje.id, datos: { diasTrabajados: 30, montos }, observaciones: "Corregida" });
  // Finiquito: el trabajador de baja puede tener su última liquidación.
  await guardarLiquidacion(autor, { periodoId: p.id, trabajadorId: baja.id, datos: { diasTrabajados: 10, montos: { ...MONTOS_EN_CERO, sueldoBase: 100000, afp: 10000 } } });
  const l = await db.liquidacionSueldo.findMany({ where: { periodoId: p.id } });
  assert.equal(l.length, 2);
  assert.equal(Number(l.find((x) => x.trabajadorId === conserje.id)!.liquido), 568592);

  // La base exige que los totales cuadren aunque alguien se salte las reglas.
  await assert.rejects(db.liquidacionSueldo.update({ where: { id: l[0].id }, data: { liquido: 1 } }));

  const libro = (await libroDelMes(adm.id, c.id, p.id))!;
  assert.deepEqual(libro.filas.map((f) => f.nombre), ["Conserje Ficticio", "Jardinero Ficticio"]);
  assert.deepEqual(libro.sinLiquidacion.map((t) => t.id), [aseo.id]);

  // Planilla: todo o nada; el que ya tiene liquidación se reemplaza.
  const r = await importarLiquidaciones(autor, p.id, [
    { trabajadorId: aseo.id, datos: { diasTrabajados: 30, montos: { ...MONTOS_EN_CERO, sueldoBase: 500000, afp: 50000 } } },
    { trabajadorId: baja.id, datos: { diasTrabajados: 10, montos: { ...MONTOS_EN_CERO, sueldoBase: 120000, afp: 12000 } } },
  ]);
  assert.deepEqual([r.nuevas, r.corregidas], [1, 1]);

  // Carga de egresos: los del libro con líquido, Previred e impuesto; nada desde montos de referencia.
  const carga = await cargarRemuneraciones(autor, p.id);
  assert.equal(carga.cargados, 3);
  assert.equal(carga.desdeLibro, 3);
  const g = await db.gasto.findMany({ where: { periodoId: p.id, trabajadorId: conserje.id }, orderBy: { descripcion: "asc" } });
  assert.deepEqual(
    g.map((x) => [x.descripcion.split(" ")[0], Number(x.monto)]).sort(([a], [b]) => String(a).localeCompare(String(b), "es")),
    [["Imposiciones", 79412 + 49963 + 4283 + 35000], ["Impuesto", 1500], ["Sueldo", 568592]],
  );
  assert.equal(carga.total, 568592 + 168658 + 1500 + 450000 + 50000 + 108000 + 12000);

  // Ya cargada: no se puede corregir ni quitar.
  await assert.rejects(guardarLiquidacion(autor, { periodoId: p.id, trabajadorId: conserje.id, datos: { diasTrabajados: 30, montos } }), /ya se cargaron como egresos/);
  await assert.rejects(borrarLiquidacion(autor, p.id, conserje.id), /ya se cargaron como egresos/);

  // Mes cerrado: no se puede registrar una liquidación con fecha de ese mes.
  const p2 = await db.periodo.create({ data: { administradoraId: adm.id, condominioId: c.id, anio: 2026, mes: 12, estado: "CERRADO", mesCerradoEn: new Date() } });
  await assert.rejects(guardarLiquidacion(autor, { periodoId: p2.id, trabajadorId: aseo.id, datos: { diasTrabajados: 30, montos } }), /está cerrado/);

  // Otra administradora no ve ni escribe en este libro.
  const otra = { ...autor, administradoraId: "otra-administradora" };
  await assert.rejects(guardarLiquidacion(otra, { periodoId: p.id, trabajadorId: aseo.id, datos: { diasTrabajados: 30, montos } }), /Mes no encontrado/);
  assert.equal(await libroDelMes("otra-administradora", c.id, p.id), null);
});
