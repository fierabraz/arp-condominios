import "server-only";
// REM-002 · Libro de remuneraciones del mes y liquidación de sueldo de un trabajador, en PDF.
// Los montos son los que informó el contador; Ayllukuna solo los suma.

import { ANCHO, cifras, COLOR, encabezado, generarPdf, MARGEN, subtitulo, tabla, type Pdf } from "@/lib/pdf";
import { MARCA } from "@/lib/marca";
import { formatoFecha, formatoFechaHora, formatoMoneda } from "@/lib/formato";
import { camposDe, totalesLibro, totalesLiquidacion, type Montos } from "@/lib/liquidaciones";

export type FilaPdf = { nombre: string; rut: string | null; cargo: string; diasTrabajados: number; montos: Montos };
type Cabecera = { comunidad: string; direccion: string; mes: string; moneda: string };

const NOTA =
  "Montos informados por el contador de la comunidad. Ayllukuna no calcula cotizaciones ni impuestos: suma los montos y verifica que el líquido cuadre con haberes menos descuentos.";

/** El libro del mes, en A4 horizontal: una fila por trabajador y una columna por concepto. */
export function pdfLibroRemuneraciones(c: Cabecera, filas: FilaPdf[]) {
  const n = (x: number) => Math.round(x).toLocaleString("es-CL");
  const tot = totalesLibro(filas.map((f) => f.montos));
  return generarPdf(
    `Libro de remuneraciones - ${c.mes}`,
    (doc) => {
      const x0 = 28;
      const ancho = doc.page.width - x0 * 2;
      doc.font("Helvetica").fontSize(9).fillColor(COLOR.suave).text(`${MARCA.nombre} · ${c.comunidad} · ${c.direccion}`, x0, 28);
      doc.font("Helvetica-Bold").fontSize(16).fillColor(COLOR.texto).text(`Libro de remuneraciones · ${c.mes}`, x0);
      doc.font("Helvetica").fontSize(8.5).fillColor(COLOR.suave).text(`${filas.length} trabajador(es). Montos en ${c.moneda}. ${NOTA}`, x0, doc.y + 2, { width: ancho });
      doc.moveDown(0.8);

      type Col = { titulo: string; valor: (f: FilaPdf) => string; total?: string };
      const t = (f: FilaPdf) => totalesLiquidacion(f.montos);
      const monto = (clave: keyof Montos, titulo: string): Col => ({ titulo, valor: (f) => n(f.montos[clave]), total: n(tot[clave]) });
      const cols: Col[] = [
        ...camposDe("IMPONIBLE").map((k) => monto(k.clave, k.corta)),
        { titulo: "Total imponible", valor: (f) => n(t(f).totalImponible), total: n(tot.totalImponible) },
        ...camposDe("NO_IMPONIBLE").map((k) => monto(k.clave, k.corta)),
        { titulo: "Total haberes", valor: (f) => n(t(f).totalHaberes), total: n(tot.totalHaberes) },
        ...camposDe("DESCUENTO").map((k) => monto(k.clave, k.corta)),
        { titulo: "Total desc.", valor: (f) => n(t(f).totalDescuentos), total: n(tot.totalDescuentos) },
        { titulo: "Líquido", valor: (f) => n(t(f).liquido), total: n(tot.liquido) },
        monto("aportesEmpleador", "Aportes empl."),
      ];
      const anchoNombre = 112;
      const anchoDias = 22;
      const w = (ancho - anchoNombre - anchoDias) / cols.length;
      const fuertes = new Set(["Total imponible", "Total haberes", "Total desc.", "Líquido"]);

      const encabezadoTabla = () => {
        const y = doc.y;
        doc.rect(x0, y, ancho, 24).fill(COLOR.fondo);
        doc.font("Helvetica-Bold").fontSize(6.5).fillColor(COLOR.suave);
        doc.text("Trabajador", x0 + 3, y + 4, { width: anchoNombre - 6 });
        doc.text("Días", x0 + anchoNombre, y + 4, { width: anchoDias - 2, align: "right" });
        cols.forEach((col, i) => doc.text(col.titulo, x0 + anchoNombre + anchoDias + i * w, y + 4, { width: w - 3, align: "right" }));
        doc.y = y + 24;
      };
      const fila = (nombre: string, detalle: string, dias: string, valores: string[], negrita: boolean) => {
        const alto = detalle ? 22 : 16;
        if (doc.y + alto > doc.page.height - 40) {
          doc.addPage();
          doc.y = 28;
          encabezadoTabla();
        }
        const y = doc.y;
        doc.font(negrita ? "Helvetica-Bold" : "Helvetica").fontSize(7).fillColor(COLOR.texto);
        doc.text(nombre, x0 + 3, y + 3, { width: anchoNombre - 6, lineBreak: false, ellipsis: true });
        if (detalle) doc.font("Helvetica").fontSize(6).fillColor(COLOR.suave).text(detalle, x0 + 3, y + 12, { width: anchoNombre - 6, lineBreak: false, ellipsis: true });
        doc.font(negrita ? "Helvetica-Bold" : "Helvetica").fontSize(7).fillColor(COLOR.texto);
        doc.text(dias, x0 + anchoNombre, y + 3, { width: anchoDias - 2, align: "right", lineBreak: false });
        valores.forEach((v, i) => {
          doc.font(negrita || fuertes.has(cols[i].titulo) ? "Helvetica-Bold" : "Helvetica").fontSize(7);
          doc.text(v, x0 + anchoNombre + anchoDias + i * w, y + 3, { width: w - 3, align: "right", lineBreak: false });
        });
        doc.moveTo(x0, y + alto).lineTo(x0 + ancho, y + alto).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
        doc.y = y + alto;
      };

      encabezadoTabla();
      for (const f of filas) {
        fila(f.nombre, [f.rut ? `RUT ${f.rut}` : null, f.cargo].filter(Boolean).join(" · "), String(f.diasTrabajados), cols.map((col) => col.valor(f)), false);
      }
      fila("Totales del mes", "", "", cols.map((col) => col.total ?? ""), true);

      doc.moveDown(1);
      doc.x = x0;
      doc.font("Helvetica").fontSize(8.5).fillColor(COLOR.texto);
      doc.text(`A pagar en Previred (cotizaciones del trabajador más aportes del empleador): ${formatoMoneda(tot.previred, c.moneda)}.`, x0, doc.y, { width: ancho });
      doc.text(`Impuesto único retenido, a declarar en el Formulario 29: ${formatoMoneda(tot.impuestoUnico, c.moneda)}.`, { width: ancho });
      doc.text(`Costo total de remuneraciones para la comunidad: ${formatoMoneda(tot.costoEmpleador, c.moneda)}.`, { width: ancho });
      doc.moveDown(0.6);
      doc.fontSize(7.5).fillColor(COLOR.suave).text(`Generado el ${formatoFechaHora(new Date())} con ${MARCA.nombre}.`, { width: ancho });
    },
    { horizontal: true },
  );
}

export type DatosTrabajadorPdf = {
  nombre: string;
  rut: string | null;
  cargo: string;
  tipoContrato: string | null;
  fechaIngreso: Date | null;
  afp: string | null;
  salud: string | null;
};

/** La liquidación de sueldo de un trabajador en el mes, con espacio para la firma. */
export function pdfLiquidacionSueldo(c: Cabecera, t: DatosTrabajadorPdf, l: { diasTrabajados: number; montos: Montos; observaciones: string | null }) {
  const $ = (x: number) => formatoMoneda(x, c.moneda);
  const tot = totalesLiquidacion(l.montos);
  return generarPdf(`Liquidación de sueldo - ${t.nombre} - ${c.mes}`, (doc) => {
    encabezado(doc, { arriba: `${MARCA.nombre} · ${c.comunidad} · ${c.direccion}`, titulo: `Liquidación de sueldo · ${c.mes}`, abajo: `Empleador: ${c.comunidad}` });

    subtitulo(doc, "Trabajador");
    datos(doc, [
      ["Nombre", t.nombre],
      ["RUT", t.rut ?? "Sin dato"],
      ["Cargo", t.cargo],
      ["Contrato", t.tipoContrato ?? "Sin dato"],
      ["Fecha de ingreso", t.fechaIngreso ? formatoFecha(t.fechaIngreso) : "Sin dato"],
      ["AFP", t.afp ?? "Sin dato"],
      ["Salud", t.salud ?? "Sin dato"],
      ["Días trabajados", String(l.diasTrabajados)],
    ]);

    const col = [
      { titulo: "Concepto", ancho: ANCHO * 0.7 },
      { titulo: "Monto", ancho: ANCHO * 0.3, alinear: "right" as const },
    ];
    const lineas = (g: "IMPONIBLE" | "NO_IMPONIBLE" | "DESCUENTO") => camposDe(g).filter((k) => l.montos[k.clave] > 0).map((k) => ({ celdas: [k.etiqueta, $(l.montos[k.clave])] }));
    subtitulo(doc, "Haberes");
    tabla(doc, col, [
      ...lineas("IMPONIBLE"),
      { celdas: ["Total imponible", $(tot.totalImponible)], fuerte: true },
      ...lineas("NO_IMPONIBLE"),
      { celdas: ["Total haberes", $(tot.totalHaberes)], fuerte: true },
    ]);
    subtitulo(doc, "Descuentos");
    tabla(doc, col, [...lineas("DESCUENTO"), { celdas: ["Total descuentos", $(tot.totalDescuentos)], fuerte: true }]);

    cifras(doc, [
      { etiqueta: "Total haberes", valor: $(tot.totalHaberes) },
      { etiqueta: "Total descuentos", valor: $(tot.totalDescuentos) },
      { etiqueta: "Líquido a pagar", valor: $(tot.liquido) },
    ]);
    doc.font("Helvetica").fontSize(9).fillColor(COLOR.suave);
    if (l.montos.aportesEmpleador > 0) doc.text(`Aportes del empleador (no se descuentan al trabajador): ${$(l.montos.aportesEmpleador)}.`, MARGEN, doc.y, { width: ANCHO });
    if (l.observaciones) doc.text(`Observaciones: ${l.observaciones}`, MARGEN, doc.y, { width: ANCHO });
    doc.text(NOTA, MARGEN, doc.y + 4, { width: ANCHO });

    // Firmas
    const y = Math.max(doc.y + 60, doc.page.height - MARGEN - 70);
    if (y + 30 > doc.page.height - MARGEN) doc.addPage();
    const yy = Math.min(y, doc.page.height - MARGEN - 40);
    const w = ANCHO / 2 - 20;
    for (const [i, texto] of ["Firma del empleador", "Recibí conforme: firma del trabajador"].entries()) {
      const x = MARGEN + i * (w + 40);
      doc.moveTo(x, yy).lineTo(x + w, yy).lineWidth(0.75).strokeColor(COLOR.texto).stroke();
      doc.font("Helvetica").fontSize(9).fillColor(COLOR.suave).text(texto, x, yy + 6, { width: w, align: "center" });
    }
  });
}

function datos(doc: Pdf, pares: [string, string][]) {
  const y0 = doc.y;
  const w = ANCHO / 2;
  pares.forEach(([k, v], i) => {
    const x = MARGEN + (i % 2) * w;
    const y = y0 + Math.floor(i / 2) * 18;
    doc.font("Helvetica").fontSize(9).fillColor(COLOR.suave).text(k, x, y, { width: 95, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(9).fillColor(COLOR.texto).text(v, x + 95, y, { width: w - 100, lineBreak: false, ellipsis: true });
  });
  doc.x = MARGEN;
  doc.y = y0 + Math.ceil(pares.length / 2) * 18 + 10;
}
