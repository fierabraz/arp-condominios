import { requireAdministradora, puedeVerPropiedad } from "@/lib/auth";
import { nombrePeriodo } from "@/lib/cobro";
import { respuestaPdf } from "@/lib/pdf";
import { libroDelMes } from "@/lib/remuneraciones-servicio";
import { pdfLibroRemuneraciones } from "@/lib/documento-remuneraciones";

// REM-002 · Libro de remuneraciones del mes en PDF (A4 horizontal).

export async function GET(_: Request, { params }: RouteContext<"/condominios/[id]/remuneraciones/libro/[periodoId]/documento">) {
  const { id, periodoId } = await params;
  const { usuario, administradoraId } = await requireAdministradora("propiedad.ver");
  if (!puedeVerPropiedad(usuario, id)) return new Response("No encontrado", { status: 404 });
  const libro = await libroDelMes(administradoraId, id, periodoId);
  if (!libro || libro.filas.length === 0) return new Response("No encontrado", { status: 404 });
  const { periodo, condominio } = libro;
  const pdf = await pdfLibroRemuneraciones(
    { comunidad: condominio.nombre, direccion: condominio.direccion, mes: nombrePeriodo(periodo.anio, periodo.mes), moneda: usuario.administradora?.moneda ?? "CLP" },
    libro.filas,
  );
  return respuestaPdf(pdf, `libro-remuneraciones-${periodo.anio}-${String(periodo.mes).padStart(2, "0")}.pdf`);
}
