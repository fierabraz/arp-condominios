"use server";

// FIN-COMP · Entrega D · Remuneraciones básicas: personal de la comunidad y carga mensual.
// REM-002 · Libro de remuneraciones: datos del trabajador, liquidaciones del mes y planilla Excel.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdministradora } from "@/lib/auth";
import { puede } from "@/lib/permisos";
import { db } from "@/lib/db";
import { registrar } from "@/lib/registro";
import { aTexto, erroresDe, type EstadoForm } from "@/lib/forms";
import { leerMonto } from "@/lib/apertura";
import { borrarLiquidacion, cargarRemuneraciones, ErrorRemuneracion, guardarLiquidacion, importarLiquidaciones } from "@/lib/remuneraciones-servicio";
import { formatoMoneda } from "@/lib/formato";
import { formatoRut, normalizarRut, rutValido } from "@/lib/pagos";
import { CAMPOS_LIQUIDACION, leerPlanillaLibro, MONTOS_EN_CERO } from "@/lib/liquidaciones";
import { abrirArchivo } from "@/lib/importacion-servicio";
import { MesCerrado } from "@/lib/mes-cerrado";

async function admin(condominioId: string) {
  const { usuario, administradoraId } = await requireAdministradora("propiedad.administrar");
  if (!puede(usuario, "propiedad.administrar", condominioId)) return null;
  const c = await db.condominio.findFirst({ where: { id: condominioId, administradoraId }, select: { id: true } });
  return c ? { usuario, administradoraId } : null;
}

const monto = (v: FormDataEntryValue | null) => {
  const t = aTexto(v);
  return t === undefined ? undefined : (leerMonto(t) ?? Number.NaN);
};
const TrabajadorSchema = z.object({
  nombre: z.string({ error: "Escribe el nombre." }).trim().min(2, { error: "Escribe el nombre." }).max(120),
  cargo: z.string({ error: "Escribe el cargo." }).trim().min(2, { error: "Escribe el cargo (conserje, aseo…)." }).max(80),
  liquido: z.number({ error: "Escribe el sueldo líquido." }).gt(0, { error: "Debe ser mayor que 0." }).max(100_000_000),
  imposiciones: z.number({ error: "Monto no válido." }).min(0, { error: "No puede ser negativo." }).max(100_000_000).optional(),
});

// REM-002: datos que pide el libro de remuneraciones. Todos opcionales.
const DatosLibroSchema = z.object({
  rut: z
    .string()
    .trim()
    .refine((r) => rutValido(r), { error: "El RUT no es válido (revisa el dígito verificador)." })
    .transform((r) => formatoRut(normalizarRut(r)))
    .optional(),
  fechaIngreso: z.iso.date({ error: "Fecha de ingreso no válida." }).optional(),
  tipoContrato: z.enum(["INDEFINIDO", "PLAZO_FIJO", "POR_OBRA"], { error: "Elige el tipo de contrato." }).optional(),
  afp: z.string().trim().max(60).optional(),
  salud: z.string().trim().max(60).optional(),
});
const datosLibro = (formData: FormData) =>
  DatosLibroSchema.safeParse({
    rut: aTexto(formData.get("rut")),
    fechaIngreso: aTexto(formData.get("fechaIngreso")),
    tipoContrato: aTexto(formData.get("tipoContrato")),
    afp: aTexto(formData.get("afp")),
    salud: aTexto(formData.get("salud")),
  });
const aBase = (d: z.infer<typeof DatosLibroSchema>) => ({
  rut: d.rut ?? null,
  fechaIngreso: d.fechaIngreso ? new Date(`${d.fechaIngreso}T00:00:00Z`) : null,
  tipoContrato: d.tipoContrato ?? null,
  afp: d.afp ?? null,
  salud: d.salud ?? null,
});

async function rutRepetido(condominioId: string, rut: string | null, salvo?: string) {
  if (!rut) return false;
  return !!(await db.trabajador.findFirst({ where: { condominioId, rut, ...(salvo ? { id: { not: salvo } } : {}) }, select: { id: true } }));
}

export async function crearTrabajadorAccion(condominioId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  const d = TrabajadorSchema.safeParse({
    nombre: aTexto(formData.get("nombre")),
    cargo: aTexto(formData.get("cargo")),
    liquido: monto(formData.get("liquido")),
    imposiciones: monto(formData.get("imposiciones")),
  });
  if (!d.success) return erroresDe(d.error);
  const extra = datosLibro(formData);
  if (!extra.success) return erroresDe(extra.error);
  const libro = aBase(extra.data);
  if (await rutRepetido(condominioId, libro.rut)) return { mensaje: "Ya hay un trabajador con ese RUT en la comunidad." };
  await db.trabajador.create({ data: { ...d.data, ...libro, imposiciones: d.data.imposiciones ?? 0, administradoraId: a.administradoraId, condominioId, creadoPor: a.usuario.nombre } });
  await registrar(a.usuario, "Agregó un trabajador", `${d.data.cargo}: líquido ${formatoMoneda(d.data.liquido)}, imposiciones ${formatoMoneda(d.data.imposiciones ?? 0)}`, condominioId);
  revalidatePath(`/condominios/${condominioId}/remuneraciones`);
  return { ok: true, mensaje: "Trabajador agregado." };
}

export async function cambiarTrabajadorAccion(condominioId: string, trabajadorId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  const t = await db.trabajador.findFirst({ where: { id: trabajadorId, condominioId, administradoraId: a.administradoraId } });
  if (!t) return { mensaje: "Trabajador no encontrado." };
  if (formData.get("datosLibro") !== null) {
    const d = TrabajadorSchema.pick({ nombre: true, cargo: true }).safeParse({ nombre: aTexto(formData.get("nombre")), cargo: aTexto(formData.get("cargo")) });
    if (!d.success) return erroresDe(d.error);
    const extra = datosLibro(formData);
    if (!extra.success) return erroresDe(extra.error);
    const libro = aBase(extra.data);
    if (await rutRepetido(condominioId, libro.rut, t.id)) return { mensaje: "Ya hay otro trabajador con ese RUT en la comunidad." };
    await db.trabajador.update({ where: { id: t.id }, data: { ...d.data, ...libro } });
    await registrar(a.usuario, "Cambió los datos de un trabajador", `${t.cargo}${d.data.cargo !== t.cargo ? ` → ${d.data.cargo}` : ""}`, condominioId);
  } else if (formData.get("activo") !== null) {
    const activo = formData.get("activo") === "1";
    await db.trabajador.update({ where: { id: t.id }, data: { activo } });
    await registrar(a.usuario, activo ? "Reactivó un trabajador" : "Dio de baja a un trabajador", t.cargo, condominioId);
  } else {
    const d = TrabajadorSchema.pick({ liquido: true, imposiciones: true }).safeParse({ liquido: monto(formData.get("liquido")), imposiciones: monto(formData.get("imposiciones")) });
    if (!d.success) return erroresDe(d.error);
    await db.trabajador.update({ where: { id: t.id }, data: { liquido: d.data.liquido, imposiciones: d.data.imposiciones ?? 0 } });
    await registrar(
      a.usuario,
      "Cambió los montos de un trabajador",
      `${t.cargo}: líquido ${formatoMoneda(t.liquido)} → ${formatoMoneda(d.data.liquido)}, imposiciones ${formatoMoneda(t.imposiciones)} → ${formatoMoneda(d.data.imposiciones ?? 0)}`,
      condominioId,
    );
  }
  revalidatePath(`/condominios/${condominioId}/remuneraciones`);
  return { ok: true, mensaje: "Guardado." };
}

export async function cargarRemuneracionesAccion(condominioId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  const periodoId = String(formData.get("periodoId") ?? "");
  const p = await db.periodo.findFirst({ where: { id: periodoId, condominioId, administradoraId: a.administradoraId }, select: { id: true } });
  if (!p) return { mensaje: "Elige el mes." };
  try {
    const r = await cargarRemuneraciones(a.usuario, p.id);
    revalidatePath(`/condominios/${condominioId}`, "layout");
    return {
      ok: true,
      mensaje: `Cargadas ${r.cargados} remuneración(es) por ${formatoMoneda(r.total)} como egresos por pagar${r.desdeLibro ? ` (${r.desdeLibro} desde el libro de remuneraciones)` : ""}.${r.omitidos ? ` ${r.omitidos} ya estaban cargadas.` : ""}`,
    };
  } catch (e) {
    if (e instanceof ErrorRemuneracion) return { mensaje: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------------------
// REM-002 · Liquidaciones del libro

async function mesDe(condominioId: string, administradoraId: string, periodoId: string) {
  return db.periodo.findFirst({ where: { id: periodoId, condominioId, administradoraId }, select: { id: true } });
}

const rutaLibro = (condominioId: string, periodoId: string) => `/condominios/${condominioId}/remuneraciones/libro/${periodoId}`;

export async function guardarLiquidacionAccion(condominioId: string, periodoId: string, trabajadorId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  if (!(await mesDe(condominioId, a.administradoraId, periodoId))) return { mensaje: "Mes no encontrado." };
  const malos: string[] = [];
  const montos = { ...MONTOS_EN_CERO };
  for (const c of CAMPOS_LIQUIDACION) {
    const t = aTexto(formData.get(c.clave));
    if (t === undefined) continue;
    const n = leerMonto(t);
    if (n === null) malos.push(c.etiqueta);
    else montos[c.clave] = n;
  }
  const control = aTexto(formData.get("liquidoInformado"));
  const liquidoInformado = control === undefined ? null : leerMonto(control);
  if (control !== undefined && liquidoInformado === null) malos.push("Líquido de la liquidación");
  if (malos.length) return { mensaje: `Monto no válido en: ${malos.join(", ")}. Escribe pesos sin decimales.` };
  const dias = Number(aTexto(formData.get("diasTrabajados")) ?? 30);
  const observaciones = aTexto(formData.get("observaciones"))?.slice(0, 500) ?? null;
  try {
    await guardarLiquidacion(a.usuario, { periodoId, trabajadorId, datos: { diasTrabajados: dias, montos, liquidoInformado }, observaciones });
  } catch (e) {
    if (e instanceof ErrorRemuneracion || e instanceof MesCerrado) return { mensaje: e.message };
    throw e;
  }
  revalidatePath(rutaLibro(condominioId, periodoId), "layout");
  return { ok: true, mensaje: "Liquidación guardada." };
}

export async function borrarLiquidacionAccion(condominioId: string, periodoId: string, trabajadorId: string): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  if (!(await mesDe(condominioId, a.administradoraId, periodoId))) return { mensaje: "Mes no encontrado." };
  try {
    await borrarLiquidacion(a.usuario, periodoId, trabajadorId);
  } catch (e) {
    if (e instanceof ErrorRemuneracion || e instanceof MesCerrado) return { mensaje: e.message };
    throw e;
  }
  revalidatePath(rutaLibro(condominioId, periodoId), "layout");
  return { ok: true, mensaje: "Liquidación quitada." };
}

export async function importarLibroAccion(condominioId: string, periodoId: string, _: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const a = await admin(condominioId);
  if (!a) return { mensaje: "Propiedad no encontrada." };
  if (!(await mesDe(condominioId, a.administradoraId, periodoId))) return { mensaje: "Mes no encontrado." };
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { mensaje: "Elige la planilla." };
  // Mismos controles de seguridad que la carga de unidades; el archivo no se guarda.
  const abierto = await abrirArchivo(archivo);
  if (!abierto.ok) return { mensaje: abierto.mensaje };
  const trabajadores = await db.trabajador.findMany({ where: { condominioId, administradoraId: a.administradoraId }, select: { id: true, rut: true, nombre: true } });
  const hoja = abierto.hojas.find((h) => h.datos.some((f) => (f ?? []).some((c) => /sueldo base/i.test(String(c ?? ""))))) ?? abierto.hojas[0];
  const lectura = leerPlanillaLibro(hoja.datos, trabajadores);
  if (lectura.errores.length) {
    const lista = lectura.errores.slice(0, 8).map((e) => `Fila ${e.fila}: ${e.mensaje}`);
    return { mensaje: `No se cargó nada. ${lista.join(" · ")}${lectura.errores.length > 8 ? ` · y ${lectura.errores.length - 8} error(es) más.` : ""}` };
  }
  try {
    const r = await importarLiquidaciones(a.usuario, periodoId, lectura.filas);
    revalidatePath(rutaLibro(condominioId, periodoId), "layout");
    return { ok: true, mensaje: `Planilla cargada: ${r.nuevas} liquidación(es) nueva(s) y ${r.corregidas} reemplazada(s). Líquido total ${formatoMoneda(r.total)}.` };
  } catch (e) {
    if (e instanceof ErrorRemuneracion || e instanceof MesCerrado) return { mensaje: `No se cargó nada. ${e.message}` };
    throw e;
  }
}
