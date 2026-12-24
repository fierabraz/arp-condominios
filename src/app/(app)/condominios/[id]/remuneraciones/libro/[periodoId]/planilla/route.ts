import writeXlsxFile from "write-excel-file/node";
import { requireAdministradora, puedeVerPropiedad } from "@/lib/auth";
import { nombrePeriodo } from "@/lib/cobro";
import { CAMPOS_LIQUIDACION, COLUMNAS_PLANILLA, totalesLibro, totalesLiquidacion } from "@/lib/liquidaciones";
import { libroDelMes } from "@/lib/remuneraciones-servicio";

// REM-002 · Libro del mes en Excel. Sirve también de planilla para el contador: trae a cada
// trabajador (con su liquidación si ya existe) y se vuelve a subir en la página del libro.

export async function GET(_: Request, { params }: RouteContext<"/condominios/[id]/remuneraciones/libro/[periodoId]/planilla">) {
  const { id, periodoId } = await params;
  const { usuario, administradoraId } = await requireAdministradora("propiedad.ver");
  if (!puedeVerPropiedad(usuario, id)) return new Response("No encontrado", { status: 404 });
  const libro = await libroDelMes(administradoraId, id, periodoId);
  if (!libro) return new Response("No encontrado", { status: 404 });
  const { periodo, condominio, filas, sinLiquidacion } = libro;
  const mes = nombrePeriodo(periodo.anio, periodo.mes);
  const negrita = (value: string) => ({ value, fontWeight: "bold" as const });
  const num = (value: number) => ({ value, type: Number, format: "#,##0" });

  const datos = [
    ...filas.map((f) => [
      { value: f.rut ?? "" },
      { value: f.nombre },
      { value: f.diasTrabajados, type: Number },
      ...CAMPOS_LIQUIDACION.map((c) => num(f.montos[c.clave])),
      num(totalesLiquidacion(f.montos).liquido),
    ]),
    // Activos sin liquidación: la fila queda lista para que el contador la llene.
    ...sinLiquidacion.map((t) => [{ value: t.rut ?? "" }, { value: t.nombre }, { value: 30, type: Number }, ...CAMPOS_LIQUIDACION.map(() => null), null]),
  ];
  const tot = totalesLibro(filas.map((f) => f.montos));

  const buffer = await writeXlsxFile([
    {
      sheet: "Libro",
      data: [COLUMNAS_PLANILLA.map((c) => ({ ...negrita(c.titulo), backgroundColor: "#E3F2EE", wrap: true })), ...datos],
      columns: [{ width: 14 }, { width: 30 }, { width: 10 }, ...CAMPOS_LIQUIDACION.map(() => ({ width: 15 })), { width: 15 }],
      stickyRowsCount: 1,
    },
    {
      sheet: "Resumen",
      data: [
        [negrita(`Libro de remuneraciones · ${mes}`), null],
        [{ value: condominio.nombre }, null],
        [],
        [negrita("Total haberes"), num(tot.totalHaberes)],
        [negrita("Total descuentos"), num(tot.totalDescuentos)],
        [negrita("Líquido a pagar"), num(tot.liquido)],
        [negrita("A pagar en Previred"), num(tot.previred)],
        [negrita("Impuesto único (F29)"), num(tot.impuestoUnico)],
        [negrita("Costo para la comunidad"), num(tot.costoEmpleador)],
        [],
        [negrita("Cómo llenar la hoja Libro"), null],
        [{ value: "•" }, { value: "Una fila por trabajador. Se reconoce por RUT; si el trabajador no tiene RUT en Ayllukuna, por el nombre exacto." }],
        [{ value: "•" }, { value: "Montos en pesos, sin decimales, tal como aparecen en la liquidación del contador. Una celda vacía es 0." }],
        [{ value: "•" }, { value: "«Líquido a pagar (control)» es opcional: si se escribe, Ayllukuna comprueba que sea igual a haberes menos descuentos." }],
        [{ value: "•" }, { value: "No agregues filas de totales. Si una fila tiene un error no se carga nada." }],
        [{ value: "•" }, { value: "Ayllukuna no calcula cotizaciones ni impuestos: usa los montos que informa el contador." }],
      ],
      columns: [{ width: 30 }, { width: 100 }],
    },
  ]).toBuffer();

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="libro-remuneraciones-${periodo.anio}-${String(periodo.mes).padStart(2, "0")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
