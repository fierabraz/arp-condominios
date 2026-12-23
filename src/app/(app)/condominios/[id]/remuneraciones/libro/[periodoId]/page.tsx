import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonDocumento, Card, Insignia, PageHeader, Tabla, Vacio } from "@/components/ui";
import { FormularioSimple } from "@/components/formulario-simple";
import { formatoMoneda } from "@/lib/formato";
import { nombrePeriodo } from "@/lib/cobro";
import { puede } from "@/lib/permisos";
import { totalesLibro, totalesLiquidacion } from "@/lib/liquidaciones";
import { libroDelMes } from "@/lib/remuneraciones-servicio";
import { condominioVisible } from "../../../condominio-actual";
import { importarLibroAccion } from "../../../../remuneraciones-actions";

// REM-002 · Libro de remuneraciones de un mes: una fila por trabajador con su liquidación.

export default async function LibroMesPage({ params }: PageProps<"/condominios/[id]/remuneraciones/libro/[periodoId]">) {
  const { id, periodoId } = await params;
  const { usuario, administradoraId, moneda } = await condominioVisible(id);
  const libro = await libroDelMes(administradoraId, id, periodoId);
  if (!libro) notFound();
  const gestiona = puede(usuario, "propiedad.administrar", id) && !libro.periodo.mesCerradoEn;
  const $ = (x: number) => formatoMoneda(x, moneda);
  const { periodo, filas, sinLiquidacion, deBaja, cargados } = libro;
  const mes = nombrePeriodo(periodo.anio, periodo.mes);
  const tot = totalesLibro(filas.map((f) => f.montos));
  const base = `/condominios/${id}/remuneraciones/libro/${periodoId}`;

  return (
    <>
      <PageHeader
        titulo={`Libro de remuneraciones · ${mes}`}
        descripcion={
          <>
            <Link href={`/condominios/${id}/remuneraciones`} className="text-marca hover:underline">
              Remuneraciones
            </Link>{" "}
            · Liquidaciones del mes con los montos que informa el contador.
          </>
        }
        acciones={
          filas.length > 0 && (
            <>
              <BotonDocumento href={`${base}/documento`}>Libro en PDF</BotonDocumento>
              <BotonDocumento href={`${base}/planilla`} target="_self">
                Libro en Excel
              </BotonDocumento>
            </>
          )
        }
      />
      {periodo.mesCerradoEn && (
        <p className="mb-6 rounded-xl bg-alerta-suave px-4 py-3 text-sm text-alerta">{mes} está cerrado: el libro queda como está y no se puede cambiar.</p>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Cifra etiqueta="Trabajadores en el libro" valor={String(filas.length)} />
        <Cifra etiqueta="Total haberes" valor={$(tot.totalHaberes)} />
        <Cifra etiqueta="Líquido a pagar" valor={$(tot.liquido)} />
        <Cifra etiqueta="Costo para la comunidad" valor={$(tot.costoEmpleador)} />
      </div>

      <Card className="mb-6">
        <h2 className="mb-3 font-bold">Liquidaciones</h2>
        {filas.length === 0 ? (
          <Vacio>Todavía no hay liquidaciones en {mes.toLowerCase()}.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Trabajador</th>
                <th className="text-right">Días</th>
                <th className="text-right">Imponible</th>
                <th className="text-right">No imponible</th>
                <th className="text-right">Descuentos</th>
                <th className="text-right">Líquido</th>
                <th className="text-right">Aportes empleador</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const t = totalesLiquidacion(f.montos);
                return (
                  <tr key={f.trabajadorId}>
                    <td>
                      <Link href={`${base}/${f.trabajadorId}`} className="font-semibold text-marca hover:underline">
                        {f.nombre}
                      </Link>
                      <span className="block text-xs text-texto-suave">
                        {f.cargo}
                        {f.rut ? ` · RUT ${f.rut}` : ""}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{f.diasTrabajados}</td>
                    <td className="text-right tabular-nums">{$(t.totalImponible)}</td>
                    <td className="text-right tabular-nums">{$(t.totalNoImponible)}</td>
                    <td className="text-right tabular-nums">{$(t.totalDescuentos)}</td>
                    <td className="text-right font-semibold tabular-nums">{$(t.liquido)}</td>
                    <td className="text-right tabular-nums">{$(f.montos.aportesEmpleador)}</td>
                    <td>{cargados.has(f.trabajadorId) ? <Insignia tono="exito">En egresos</Insignia> : <Insignia>Sin cargar</Insignia>}</td>
                  </tr>
                );
              })}
              <tr className="font-bold">
                <td>Totales</td>
                <td></td>
                <td className="text-right tabular-nums">{$(tot.totalImponible)}</td>
                <td className="text-right tabular-nums">{$(tot.totalNoImponible)}</td>
                <td className="text-right tabular-nums">{$(tot.totalDescuentos)}</td>
                <td className="text-right tabular-nums">{$(tot.liquido)}</td>
                <td className="text-right tabular-nums">{$(tot.aportesEmpleador)}</td>
                <td></td>
              </tr>
            </tbody>
          </Tabla>
        )}
        {filas.length > 0 && (
          <p className="mt-3 text-sm text-texto-suave">
            A pagar en Previred: {$(tot.previred)} (cotizaciones del trabajador más aportes del empleador). Impuesto único a declarar: {$(tot.impuestoUnico)}.
          </p>
        )}
      </Card>

      {sinLiquidacion.length > 0 && (
        <Card className="mb-6">
          <h2 className="mb-1 font-bold">Trabajadores activos sin liquidación este mes</h2>
          <p className="mb-3 text-sm text-texto-suave">Si no se registra su liquidación, al cargar las remuneraciones se usan sus montos de referencia.</p>
          <ul className="space-y-2">
            {sinLiquidacion.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borde px-4 py-2">
                <span>
                  <span className="font-semibold">{t.nombre}</span> <span className="text-sm text-texto-suave">· {t.cargo}</span>
                </span>
                {gestiona && (
                  <Link href={`${base}/${t.id}`} className="text-sm font-semibold text-marca hover:underline">
                    Registrar liquidación
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {gestiona && deBaja.length > 0 && (
        <details className="mb-6 rounded-2xl border border-borde bg-white px-5 py-3">
          <summary className="cursor-pointer text-sm font-semibold text-marca">Registrar la última liquidación de un trabajador dado de baja</summary>
          <ul className="mt-3 space-y-2">
            {deBaja.map((t) => (
              <li key={t.id}>
                <Link href={`${base}/${t.id}`} className="text-sm text-marca hover:underline">
                  {t.nombre} · {t.cargo}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}

      {gestiona && (
        <Card>
          <h2 className="mb-1 font-bold">Cargar el mes desde Excel</h2>
          <p className="mb-3 text-sm text-texto-suave">
            Descarga la planilla del mes (ya trae a los trabajadores), pídele al contador que la llene con los montos de cada liquidación y súbela aquí.
            Si una fila tiene un error no se carga nada; volver a subirla reemplaza las liquidaciones que aún no están en egresos.
          </p>
          <p className="mb-3">
            <a href={`${base}/planilla`} className="text-sm font-semibold text-marca hover:underline">
              Descargar la planilla del mes
            </a>
          </p>
          <FormularioSimple accion={importarLibroAccion.bind(null, id, periodoId)} boton="Subir planilla" variante="primario" multipart>
            <input type="file" name="archivo" accept=".xlsx,.csv" required className="block w-full text-sm" />
          </FormularioSimple>
        </Card>
      )}
    </>
  );
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <Card>
      <p className="text-sm text-texto-suave">{etiqueta}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
    </Card>
  );
}
