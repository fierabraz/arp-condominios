import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { BotonDocumento, Card, Insignia, PageHeader, Tabla, Vacio } from "@/components/ui";
import { formatoFecha, formatoFechaHora, formatoMoneda, hoyISO } from "@/lib/formato";
import { nombrePeriodo } from "@/lib/cobro";
import { ErrorCobro, previsualizarPeriodo } from "@/lib/cobro-servicio";
import { agregarGasto, cerrarPeriodo, eliminarGasto, enviarAvisos } from "../../../cobro-actions";
import { condominioVisible } from "../../condominio-actual";
import { GastoForm } from "./gasto-form";
import { CerrarForm } from "./cerrar-form";
import { EnviarForm } from "./enviar-form";
import { correoConfigurado } from "@/lib/correo";
import { saldosFondos } from "@/lib/egresos-servicio";
import { datosCierre } from "@/lib/cierre-servicio";
import { ESTADOS_MES, estadoMes } from "@/lib/cierre";
import { puede } from "@/lib/permisos";
import { FormularioSimple } from "@/components/formulario-simple";
import { cerrarMesAccion, reabrirMesAccion } from "../../../cierre-actions";
import { FormularioNota } from "../../transferencias/[transferenciaId]/formularios";

const ETIQUETAS_ENVIO = { ENVIADO: "Enviado", SIMULADO: "Prueba", ERROR: "Error" } as const;

type Envio = { estado: string; creadoEn: Date };
type Linea = { envio?: Envio; avisoId?: string; vencimiento?: Date; unidadId: string; gastoComun: number; fondoReserva: number; cargos: number; interes: number; total: number; saldo?: number };

export default async function PeriodoPage({ params }: PageProps<"/condominios/[id]/periodos/[periodoId]">) {
  const { id, periodoId } = await params;
  const { condominio, editable, moneda, administradoraId, usuario } = await condominioVisible(id);

  const periodo = await db.periodo.findFirst({
    where: { id: periodoId, condominioId: id },
    include: {
      gastos: { orderBy: [{ fecha: "asc" }, { creadoEn: "asc" }], include: { unidad: { select: { numero: true } } } },
      avisos: { include: { envios: { orderBy: { creadoEn: "desc" } } } },
    },
  });
  if (!periodo) notFound();
  const unidades = await db.unidad.findMany({
    where: { condominioId: id },
    orderBy: { numero: "asc" },
    select: { id: true, numero: true },
  });
  const proveedores = editable
    ? await db.proveedor.findMany({ where: { administradoraId }, orderBy: { nombre: "asc" }, select: { nombre: true } })
    : [];
  const cierre = periodo.estado === "CERRADO" ? await datosCierre(periodo.id, administradoraId) : null;
  const fondos = editable && periodo.estado === "ABIERTO" ? await saldosFondos(id, administradoraId) : [];
  const nombreFondo = new Map(fondos.map((f) => [f.fondo.id, f.fondo.nombre]));
  const numeroDe = new Map(unidades.map((u) => [u.id, u.numero]));
  const abierto = periodo.estado === "ABIERTO";
  const nombre = nombrePeriodo(periodo.anio, periodo.mes);
  const $ = (n: number | { toString(): string }) => formatoMoneda(n, moneda);

  const totalComun = periodo.gastos.filter((g) => g.tipo === "COMUN" && !g.fondoId).reduce((s, g) => s + Number(g.monto), 0);
  const totalIndividual = periodo.gastos.filter((g) => g.tipo === "INDIVIDUAL").reduce((s, g) => s + Number(g.monto), 0);

  let lineas: Linea[] = [];
  let errorPrevia: string | undefined;
  if (abierto) {
    try {
      lineas = await previsualizarPeriodo(periodoId, administradoraId);
    } catch (e) {
      if (!(e instanceof ErrorCobro)) throw e;
      errorPrevia = e.message;
    }
  } else {
    lineas = periodo.avisos.map((a) => ({
      avisoId: a.id,
      envio: a.envios[0],
      unidadId: a.unidadId,
      vencimiento: a.vencimiento,
      gastoComun: Number(a.gastoComun),
      fondoReserva: Number(a.fondoReserva),
      cargos: Number(a.cargos),
      interes: Number(a.interes),
      total: Number(a.total),
      saldo: Number(a.saldo),
    }));
    lineas.sort((a, b) => (numeroDe.get(a.unidadId) ?? "").localeCompare(numeroDe.get(b.unidadId) ?? "", "es", { numeric: true }));
  }
  // Avisos con día de pago propio de la unidad (vencen en otra fecha que la general del período).
  const diaPropio = (l: Linea) =>
    !!l.vencimiento && !!periodo.vencimiento && l.vencimiento.getTime() !== periodo.vencimiento.getTime();
  const conDiaPropio = lineas.filter(diaPropio).length;
  const totalLineas = lineas.reduce((s, l) => s + l.total, 0);
  const totalSaldo = lineas.reduce((s, l) => s + (l.saldo ?? 0), 0);

  // Fecha sugerida para gastos: hoy si cae dentro del período, si no el último día del período.
  const hoy = hoyISO();
  const prefijo = `${periodo.anio}-${String(periodo.mes).padStart(2, "0")}`;
  const fechaGasto = hoy.startsWith(prefijo)
    ? hoy
    : new Date(Date.UTC(periodo.anio, periodo.mes, 0)).toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        titulo={`${condominio.nombre} · ${nombre}`}
        descripcion={
          abierto
            ? "Período abierto: registra los gastos del mes y ciérralo para emitir los cobros."
            : `Avisos emitidos. Los cobros vencen el ${formatoFecha(periodo.vencimiento!)}${
                conDiaPropio ? ` (${conDiaPropio === 1 ? "1 unidad tiene" : `${conDiaPropio} unidades tienen`} su propio día de pago)` : ""
              }.`
        }
        acciones={
          !abierto && <BotonDocumento href={`/rendiciones/${periodo.id}/pdf`}>Rendición en PDF</BotonDocumento>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-texto-suave">Gastos comunes</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{$(totalComun)}</p>
        </Card>
        <Card>
          <p className="text-sm text-texto-suave">Cargos individuales</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{$(totalIndividual)}</p>
        </Card>
        <Card>
          <p className="text-sm text-texto-suave">{abierto ? "Se cobrará en total" : "Por cobrar"}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{$(abierto ? totalLineas : totalSaldo)}</p>
          <p className="mt-1 text-xs text-texto-suave">
            {abierto
              ? `Incluye fondo de reserva de ${condominio.porcentajeReserva.toString()} %`
              : `de ${$(totalLineas)} emitido`}
          </p>
        </Card>
      </div>

      {!abierto && cierre && (
        <Card className={`mb-6 ${periodo.mesCerradoEn ? "" : "border-turquesa/40"}`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Cierre del mes</h2>
            <Insignia tono={ESTADOS_MES[estadoMes(periodo)].tono}>{ESTADOS_MES[estadoMes(periodo)].texto}</Insignia>
          </div>
          {periodo.mesCerradoEn ? (
            <>
              <p className="mb-3 text-sm">
                Cerrado el {formatoFechaHora(periodo.mesCerradoEn)} por {periodo.mesCerradoPor}. Nada con fecha de {nombre.toLowerCase()} se puede agregar, cambiar
                ni anular. Los pagos que lleguen después se registran con su fecha real y se aplican a esta deuda sin alterar el cierre.
              </p>
              <div className="flex flex-wrap items-start gap-3">
                <BotonDocumento href={`/condominios/${id}/periodos/${periodo.id}/cierre`}>Informe de cierre (PDF)</BotonDocumento>
                {puede(usuario, "propiedad.habilitarCobros", id) && (
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold text-peligro">Reabrir el mes</summary>
                    <div className="mt-2 w-80 max-w-full">
                      <FormularioNota accion={reabrirMesAccion.bind(null, periodo.id)} boton="Reabrir" variante="peligro" ayuda="Motivo (queda en el registro de cambios)" />
                    </div>
                  </details>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="mb-3 text-sm text-texto-suave">
                Al cerrar, Ayllukuna guarda un resumen fijo (cobrado, recaudado, egresos, banco y fondos) y bloquea todo lo que tenga fecha de este mes.
              </p>
              {cierre.revision.bloqueos.length > 0 && (
                <ul className="mb-3 space-y-1 rounded-xl bg-peligro-suave px-3 py-2 text-sm text-peligro">
                  {cierre.revision.bloqueos.map((b) => (
                    <li key={b}>• {b}</li>
                  ))}
                </ul>
              )}
              {cierre.revision.advertencias.length > 0 && (
                <ul className="mb-3 space-y-1 rounded-xl bg-alerta-suave px-3 py-2 text-sm text-alerta">
                  {cierre.revision.advertencias.map((b) => (
                    <li key={b}>• {b}</li>
                  ))}
                </ul>
              )}
              {cierre.revision.bloqueos.length === 0 && cierre.revision.advertencias.length === 0 && (
                <p className="mb-3 rounded-xl bg-exito-suave px-3 py-2 text-sm text-exito">Todo revisado: el mes se puede cerrar.</p>
              )}
              {editable && cierre.revision.bloqueos.length === 0 && (
                <FormularioSimple accion={cerrarMesAccion.bind(null, periodo.id)} boton="Cerrar el mes" variante="primario">
                  {cierre.revision.advertencias.length > 0 && (
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" name="confirmo" value="1" required className="mt-0.5 h-5 w-5" />
                      Revisé las advertencias y quiero cerrar igual.
                    </label>
                  )}
                </FormularioSimple>
              )}
            </>
          )}
        </Card>
      )}

      {abierto && editable && (
        <Card className="mb-6">
          <h2 className="mb-4 font-medium">Registrar gasto</h2>
          <GastoForm
            accion={agregarGasto.bind(null, periodoId)}
            unidades={unidades}
            fecha={fechaGasto}
            proveedores={proveedores.map((p) => p.nombre)}
            fondos={fondos.filter((f) => f.fondo.activo).map((f) => ({ id: f.fondo.id, nombre: f.fondo.nombre, saldo: $(f.saldo) }))}
          />
        </Card>
      )}

      <h2 className="mb-3 font-medium">Gastos del mes</h2>
      {periodo.gastos.length === 0 ? (
        <Vacio>Sin gastos registrados.</Vacio>
      ) : (
        <Tabla>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Categoría</th>
              <th>Descripción</th>
              <th>Aplica a</th>
              <th className="text-right">Monto</th>
              {abierto && editable && <th></th>}
            </tr>
          </thead>
          <tbody>
            {periodo.gastos.map((g) => (
              <tr key={g.id}>
                <td className="whitespace-nowrap">{formatoFecha(g.fecha)}</td>
                <td>{g.categoria}</td>
                <td>
                  <Link href={`/condominios/${id}/egresos/${g.id}`} className="text-marca hover:underline">
                    {g.descripcion}
                  </Link>
                  {g.fondoId && (
                    <span className="ml-2 rounded bg-fondo px-1.5 py-0.5 text-xs text-texto-suave">pagado con {nombreFondo.get(g.fondoId) ?? "un fondo"}, no se reparte</span>
                  )}
                  {(g.proveedor || g.documento) && (
                    <span className="block text-xs text-texto-suave">
                      {[g.proveedor, g.documento && `doc. ${g.documento}`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </td>
                <td>{g.tipo === "COMUN" ? "Todos" : `Unidad ${g.unidad?.numero}`}</td>
                <td className="text-right tabular-nums">{$(g.monto)}</td>
                {abierto && editable && (
                  <td className="text-right">
                    <form action={eliminarGasto.bind(null, g.id)}>
                      <button className="text-sm text-peligro hover:underline">Quitar</button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}

      <div className="mb-3 mt-8 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-medium">{abierto ? "Vista previa de los cobros" : "Avisos de cobro emitidos"}</h2>
        {abierto && editable && !errorPrevia && <CerrarForm accion={cerrarPeriodo.bind(null, periodoId)} periodo={nombre} />}
        {!abierto && editable && (
          <EnviarForm accion={enviarAvisos.bind(null, periodoId)} yaEnviados={lineas.filter((l) => l.envio).length} />
        )}
      </div>
      {!abierto && editable && !correoConfigurado() && (
        <p className="mb-3 rounded-lg bg-alerta-suave px-3 py-2 text-sm text-alerta">
          Modo de prueba: aún no hay un servidor de correo configurado, así que los correos no salen. Se guarda una
          copia de cada uno en la carpeta correos-simulados para revisarlos.
        </p>
      )}
      {errorPrevia ? (
        <Vacio>
          No se puede calcular el cobro: {errorPrevia}{" "}
          <Link href={`/condominios/${id}`} className="text-marca hover:underline">
            Revisar unidades
          </Link>
        </Vacio>
      ) : (
        <Tabla>
          <thead>
            <tr>
              <th>Unidad</th>
              <th className="text-right">Gasto común</th>
              <th className="text-right">Fondo reserva</th>
              <th className="text-right">Cargos</th>
              <th className="text-right">Interés mora</th>
              <th className="text-right">Total</th>
              {!abierto && <th className="text-right">Saldo</th>}
              {!abierto && editable && <th>Correo</th>}
              {!abierto && <th></th>}
            </tr>
          </thead>
          <tbody>
            {lineas.map((l) => (
              <tr key={l.unidadId}>
                <td className="font-medium">
                  {numeroDe.get(l.unidadId)}
                  {diaPropio(l) && (
                    <span className="block text-xs font-normal text-texto-suave">vence el {formatoFecha(l.vencimiento!)}</span>
                  )}
                </td>
                <td className="text-right tabular-nums">{$(l.gastoComun)}</td>
                <td className="text-right tabular-nums">{$(l.fondoReserva)}</td>
                <td className="text-right tabular-nums">{l.cargos ? $(l.cargos) : "—"}</td>
                <td className="text-right tabular-nums">{l.interes ? $(l.interes) : "—"}</td>
                <td className="text-right font-medium tabular-nums">{$(l.total)}</td>
                {!abierto && (
                  <td className={`text-right tabular-nums ${l.saldo ? "text-alerta" : "text-exito"}`}>
                    {l.saldo ? $(l.saldo) : "Pagado"}
                  </td>
                )}
                {!abierto && editable && (
                  <td className="whitespace-nowrap text-xs text-texto-suave">
                    {l.envio
                      ? `${ETIQUETAS_ENVIO[l.envio.estado as keyof typeof ETIQUETAS_ENVIO]} ${formatoFecha(l.envio.creadoEn)}`
                      : "—"}
                  </td>
                )}
                {!abierto && (
                  <td className="text-right">
                    <a href={`/avisos/${l.avisoId}/pdf`} target="_blank" rel="noopener" className="text-sm text-marca hover:underline">
                      PDF
                    </a>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
    </>
  );
}
