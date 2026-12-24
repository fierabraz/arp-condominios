import { requireAdministradora, puedeVerPropiedad } from "@/lib/auth";
import { db } from "@/lib/db";
import { nombrePeriodo } from "@/lib/cobro";
import { respuestaPdf } from "@/lib/pdf";
import { montosDe } from "@/lib/liquidaciones";
import { pdfLiquidacionSueldo } from "@/lib/documento-remuneraciones";

// REM-002 · Liquidación de sueldo de un trabajador en el mes, en PDF.

const CONTRATOS = { INDEFINIDO: "Indefinido", PLAZO_FIJO: "Plazo fijo", POR_OBRA: "Por obra o faena" } as const;

export async function GET(_: Request, { params }: RouteContext<"/condominios/[id]/remuneraciones/libro/[periodoId]/[trabajadorId]/documento">) {
  const { id, periodoId, trabajadorId } = await params;
  const { usuario, administradoraId } = await requireAdministradora("propiedad.ver");
  if (!puedeVerPropiedad(usuario, id)) return new Response("No encontrado", { status: 404 });
  const l = await db.liquidacionSueldo.findFirst({
    where: { periodoId, trabajadorId, condominioId: id, administradoraId },
    include: { trabajador: true, periodo: { select: { anio: true, mes: true } } },
  });
  if (!l) return new Response("No encontrado", { status: 404 });
  const c = await db.condominio.findFirstOrThrow({ where: { id, administradoraId }, select: { nombre: true, direccion: true } });
  const t = l.trabajador;
  const pdf = await pdfLiquidacionSueldo(
    { comunidad: c.nombre, direccion: c.direccion, mes: nombrePeriodo(l.periodo.anio, l.periodo.mes), moneda: usuario.administradora?.moneda ?? "CLP" },
    { nombre: t.nombre, rut: t.rut, cargo: l.cargo, tipoContrato: t.tipoContrato ? CONTRATOS[t.tipoContrato] : null, fechaIngreso: t.fechaIngreso, afp: t.afp, salud: t.salud },
    { diasTrabajados: l.diasTrabajados, montos: montosDe(l), observaciones: l.observaciones },
  );
  return respuestaPdf(pdf, `liquidacion-${l.periodo.anio}-${String(l.periodo.mes).padStart(2, "0")}.pdf`);
}
