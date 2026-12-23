// REM-002 · Libro de remuneraciones. Reglas puras (sin base de datos) de la liquidación mensual de
// cada trabajador. Ayllukuna NO calcula cotizaciones ni impuestos: los montos son los que informa el
// contador. Aquí solo se suman, se cuadran y se arma el libro del mes.

import { leerMonto } from "@/lib/apertura";

export type GrupoLiquidacion = "IMPONIBLE" | "NO_IMPONIBLE" | "DESCUENTO" | "EMPLEADOR";

/** Los montos de una liquidación, en el orden de las columnas del libro. */
export const CAMPOS_LIQUIDACION = [
  { clave: "sueldoBase", etiqueta: "Sueldo base", corta: "Sueldo base", grupo: "IMPONIBLE" },
  { clave: "gratificacion", etiqueta: "Gratificación", corta: "Gratific.", grupo: "IMPONIBLE" },
  { clave: "horasExtra", etiqueta: "Horas extra", corta: "H. extra", grupo: "IMPONIBLE" },
  { clave: "bonosImponibles", etiqueta: "Bonos y otros haberes imponibles", corta: "Bonos", grupo: "IMPONIBLE" },
  { clave: "colacion", etiqueta: "Asignación de colación", corta: "Colación", grupo: "NO_IMPONIBLE" },
  { clave: "movilizacion", etiqueta: "Asignación de movilización", corta: "Moviliz.", grupo: "NO_IMPONIBLE" },
  { clave: "otrosNoImponibles", etiqueta: "Otros haberes no imponibles", corta: "Otros no imp.", grupo: "NO_IMPONIBLE" },
  { clave: "afp", etiqueta: "Cotización AFP", corta: "AFP", grupo: "DESCUENTO" },
  { clave: "salud", etiqueta: "Cotización de salud (Fonasa o isapre)", corta: "Salud", grupo: "DESCUENTO" },
  { clave: "seguroCesantia", etiqueta: "Seguro de cesantía (trabajador)", corta: "Cesantía", grupo: "DESCUENTO" },
  { clave: "impuestoUnico", etiqueta: "Impuesto único", corta: "Impuesto", grupo: "DESCUENTO" },
  { clave: "otrosDescuentos", etiqueta: "Otros descuentos (anticipos, préstamos…)", corta: "Otros desc.", grupo: "DESCUENTO" },
  { clave: "aportesEmpleador", etiqueta: "Aportes del empleador (SIS, cesantía, mutual…)", corta: "Aportes empl.", grupo: "EMPLEADOR" },
] as const satisfies readonly { clave: string; etiqueta: string; corta: string; grupo: GrupoLiquidacion }[];

export type ClaveMonto = (typeof CAMPOS_LIQUIDACION)[number]["clave"];
export type Montos = Record<ClaveMonto, number>;

export const GRUPOS: Record<GrupoLiquidacion, string> = {
  IMPONIBLE: "Haberes imponibles",
  NO_IMPONIBLE: "Haberes no imponibles",
  DESCUENTO: "Descuentos del trabajador",
  EMPLEADOR: "Costo adicional del empleador",
};

export const camposDe = (g: GrupoLiquidacion) => CAMPOS_LIQUIDACION.filter((c) => c.grupo === g);

export const MONTOS_EN_CERO = Object.fromEntries(CAMPOS_LIQUIDACION.map((c) => [c.clave, 0])) as Montos;

export type Totales = {
  totalImponible: number;
  totalNoImponible: number;
  totalHaberes: number;
  /** AFP + salud + cesantía: lo que se descuenta para pagar en Previred. */
  descuentosPrevisionales: number;
  totalDescuentos: number;
  liquido: number;
  /** Lo que se paga en Previred: cotizaciones del trabajador + aportes del empleador. */
  previred: number;
  /** Lo que le cuesta a la comunidad: haberes + aportes del empleador. */
  costoEmpleador: number;
};

const suma = (m: Montos, g: GrupoLiquidacion) => camposDe(g).reduce((s, c) => s + m[c.clave], 0);

export function totalesLiquidacion(m: Montos): Totales {
  const totalImponible = suma(m, "IMPONIBLE");
  const totalNoImponible = suma(m, "NO_IMPONIBLE");
  const totalHaberes = totalImponible + totalNoImponible;
  const descuentosPrevisionales = m.afp + m.salud + m.seguroCesantia;
  const totalDescuentos = suma(m, "DESCUENTO");
  return {
    totalImponible,
    totalNoImponible,
    totalHaberes,
    descuentosPrevisionales,
    totalDescuentos,
    liquido: totalHaberes - totalDescuentos,
    previred: descuentosPrevisionales + m.aportesEmpleador,
    costoEmpleador: totalHaberes + m.aportesEmpleador,
  };
}

export type DatosLiquidacion = { diasTrabajados: number; montos: Montos; liquidoInformado?: number | null };

/**
 * Errores de una liquidación antes de guardarla. `liquidoInformado` es el líquido que dice la
 * liquidación del contador: si no coincide con haberes − descuentos, algo se escribió mal.
 */
export function revisarLiquidacion(d: DatosLiquidacion): string[] {
  const errores: string[] = [];
  if (!Number.isInteger(d.diasTrabajados) || d.diasTrabajados < 0 || d.diasTrabajados > 31) errores.push("Los días trabajados van de 0 a 31.");
  for (const c of CAMPOS_LIQUIDACION) {
    const v = d.montos[c.clave];
    if (!Number.isInteger(v) || v < 0) errores.push(`${c.etiqueta}: monto en pesos, sin decimales ni signo negativo.`);
    else if (v > 100_000_000) errores.push(`${c.etiqueta}: monto demasiado alto.`);
  }
  if (errores.length) return errores;
  const t = totalesLiquidacion(d.montos);
  if (t.totalHaberes <= 0) errores.push("La liquidación no tiene haberes: escribe al menos el sueldo base.");
  else if (t.liquido < 0) errores.push("Los descuentos superan a los haberes: el líquido quedaría negativo.");
  if (d.liquidoInformado != null && t.liquido >= 0 && d.liquidoInformado !== t.liquido) {
    const dif = d.liquidoInformado - t.liquido;
    errores.push(
      `No cuadra: haberes − descuentos da ${miles(t.liquido)}, pero el líquido de la liquidación es ${miles(d.liquidoInformado)} (diferencia ${dif > 0 ? "+" : "−"}${miles(Math.abs(dif))}). Revisa los montos.`,
    );
  }
  return errores;
}

const miles = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Totales del libro del mes: suma de cada columna y de cada total. */
export function totalesLibro(filas: Montos[]): Montos & Totales {
  const m = { ...MONTOS_EN_CERO };
  for (const f of filas) for (const c of CAMPOS_LIQUIDACION) m[c.clave] += f[c.clave];
  return { ...m, ...totalesLiquidacion(m) };
}

/** Lee los montos guardados (Decimal de Prisma, texto o número) como pesos enteros. */
export function montosDe(fila: Partial<Record<ClaveMonto, unknown>>): Montos {
  return Object.fromEntries(CAMPOS_LIQUIDACION.map((c) => [c.clave, Math.round(Number(fila[c.clave] ?? 0))])) as Montos;
}

// ---------------------------------------------------------------------------
// Planilla del libro (Excel): una fila por trabajador, una columna por monto.

export const COLUMNAS_PLANILLA = [
  { clave: "rut", titulo: "RUT" },
  { clave: "nombre", titulo: "Nombre" },
  { clave: "dias", titulo: "Días trabajados" },
  ...CAMPOS_LIQUIDACION.map((c) => ({ clave: c.clave, titulo: c.etiqueta })),
  { clave: "liquidoInformado", titulo: "Líquido a pagar (control)" },
] as const;

export type TrabajadorPlanilla = { id: string; rut: string | null; nombre: string };
export type FilaPlanilla = { fila: number; trabajadorId: string; nombre: string; datos: DatosLiquidacion };
export type ErrorPlanilla = { fila: number; mensaje: string };

const normal = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
const rutNormal = (s: unknown) => String(s ?? "").replace(/[.\s-]/g, "").toUpperCase();

/**
 * Lee la planilla del libro (la que descarga Ayllukuna, llenada por el contador). Reconoce las
 * columnas por su título, en cualquier orden. Cada fila se asocia al trabajador por RUT o, si el
 * trabajador no tiene RUT registrado, por nombre exacto. Si hay un error, no se carga nada.
 */
export function leerPlanillaLibro(hoja: unknown[][], trabajadores: TrabajadorPlanilla[]): { filas: FilaPlanilla[]; errores: ErrorPlanilla[] } {
  const errores: ErrorPlanilla[] = [];
  const filas: FilaPlanilla[] = [];
  const iEnc = hoja.findIndex((f) => (f ?? []).some((c) => normal(c) === "rut") || (f ?? []).some((c) => normal(c) === "nombre"));
  if (iEnc < 0) return { filas, errores: [{ fila: 1, mensaje: "No se encontró la fila de títulos (RUT, Nombre, Sueldo base…). Usa la planilla que descarga Ayllukuna." }] };
  const titulos = hoja[iEnc].map(normal);
  const col = Object.fromEntries(COLUMNAS_PLANILLA.map((c) => [c.clave, titulos.indexOf(normal(c.titulo))])) as Record<(typeof COLUMNAS_PLANILLA)[number]["clave"], number>;
  if (col.sueldoBase < 0) return { filas, errores: [{ fila: iEnc + 1, mensaje: "Falta la columna «Sueldo base». Usa la planilla que descarga Ayllukuna." }] };
  const porRut = new Map(trabajadores.filter((t) => t.rut).map((t) => [rutNormal(t.rut), t]));
  const porNombre = new Map(trabajadores.map((t) => [normal(t.nombre), t]));
  const vistos = new Set<string>();

  for (let i = iEnc + 1; i < hoja.length; i++) {
    const f = hoja[i] ?? [];
    const fila = i + 1;
    const celda = (k: keyof typeof col) => (col[k] >= 0 ? f[col[k]] : null);
    const vacia = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
    if (f.every(vacia)) continue;
    if (/^total/.test(normal(celda("nombre"))) || /^total/.test(normal(celda("rut")))) continue;
    const rut = rutNormal(celda("rut"));
    // Por RUT; si el RUT no está registrado, por nombre, pero solo a un trabajador que aún no tiene RUT.
    const porNom = porNombre.get(normal(celda("nombre")));
    const t = rut ? (porRut.get(rut) ?? (porNom && !porNom.rut ? porNom : undefined)) : porNom;
    if (!t) {
      errores.push({ fila, mensaje: `No hay un trabajador de la comunidad con ${rut ? `RUT ${String(celda("rut"))}` : `nombre «${String(celda("nombre") ?? "")}»`}. Agrégalo primero en Remuneraciones.` });
      continue;
    }
    if (vistos.has(t.id)) {
      errores.push({ fila, mensaje: `${t.nombre} aparece dos veces en la planilla.` });
      continue;
    }
    vistos.add(t.id);
    const malos: string[] = [];
    const montos = { ...MONTOS_EN_CERO };
    for (const c of CAMPOS_LIQUIDACION) {
      const v = celda(c.clave);
      if (vacia(v)) continue;
      const n = leerMonto(v);
      if (n === null) malos.push(c.etiqueta);
      else montos[c.clave] = n;
    }
    const diasCelda = celda("dias");
    const dias = vacia(diasCelda) ? 30 : Number(diasCelda);
    const control = celda("liquidoInformado");
    const liquidoInformado = vacia(control) ? null : leerMonto(control);
    if (!vacia(control) && liquidoInformado === null) malos.push("Líquido a pagar (control)");
    if (malos.length) {
      errores.push({ fila, mensaje: `${t.nombre}: monto no válido en ${malos.join(", ")}.` });
      continue;
    }
    const datos = { diasTrabajados: dias, montos, liquidoInformado };
    for (const e of revisarLiquidacion(datos)) errores.push({ fila, mensaje: `${t.nombre}: ${e}` });
    filas.push({ fila, trabajadorId: t.id, nombre: t.nombre, datos });
  }
  if (!filas.length && !errores.length) errores.push({ fila: iEnc + 2, mensaje: "La planilla no tiene trabajadores." });
  return { filas: errores.length ? [] : filas, errores };
}
