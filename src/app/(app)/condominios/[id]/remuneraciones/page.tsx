import Link from "next/link";
import { db } from "@/lib/db";
import { Card, Campo, Input, Insignia, PageHeader, Select, Tabla, Vacio } from "@/components/ui";
import { FormularioSimple } from "@/components/formulario-simple";
import { formatoFecha, formatoMoneda } from "@/lib/formato";
import { nombrePeriodo } from "@/lib/cobro";
import { puede } from "@/lib/permisos";
import { condominioVisible } from "../condominio-actual";
import { cambiarTrabajadorAccion, cargarRemuneracionesAccion, crearTrabajadorAccion } from "../../remuneraciones-actions";

// FIN-COMP · Entrega D · Remuneraciones básicas: registro del personal y carga mensual como egresos.
// REM-002 · Libro de remuneraciones: acceso al libro de cada mes y datos del trabajador para el libro.

const CONTRATOS = { INDEFINIDO: "Indefinido", PLAZO_FIJO: "Plazo fijo", POR_OBRA: "Por obra o faena" } as const;

export default async function RemuneracionesPage({ params }: PageProps<"/condominios/[id]/remuneraciones">) {
  const { id } = await params;
  const { condominio, usuario, administradoraId, moneda } = await condominioVisible(id);
  const gestiona = puede(usuario, "propiedad.administrar", id);
  const [trabajadores, abiertos, ultimos, meses] = await Promise.all([
    db.trabajador.findMany({ where: { condominioId: id, administradoraId }, orderBy: [{ activo: "desc" }, { nombre: "asc" }] }),
    db.periodo.findMany({ where: { condominioId: id, administradoraId, estado: "ABIERTO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }], select: { id: true, anio: true, mes: true } }),
    db.gasto.findMany({
      where: { administradoraId, trabajadorId: { not: null }, periodo: { condominioId: id } },
      orderBy: [{ fecha: "desc" }, { creadoEn: "desc" }],
      take: 30,
      select: { id: true, descripcion: true, monto: true, estadoPago: true, proveedor: true, periodo: { select: { anio: true, mes: true } } },
    }),
    db.periodo.findMany({
      where: { condominioId: id, administradoraId, deApertura: false },
      orderBy: [{ anio: "desc" }, { mes: "desc" }],
      take: 12,
      select: { id: true, anio: true, mes: true, mesCerradoEn: true, _count: { select: { liquidaciones: true } }, liquidaciones: { select: { liquido: true } } },
    }),
  ]);
  const $ = (x: number | { toString(): string }) => formatoMoneda(x, moneda);
  const activos = trabajadores.filter((t) => t.activo);
  const mensual = activos.reduce((s, t) => s + Number(t.liquido) + Number(t.imposiciones), 0);
  return (
    <>
      <PageHeader titulo="Remuneraciones" descripcion={`${condominio.nombre} · Personal de la comunidad y sus pagos mensuales.`} />
      <p className="mb-6 rounded-xl bg-alerta-suave px-4 py-3 text-sm text-alerta">
        Ayllukuna no calcula liquidaciones de sueldo, imposiciones ni impuestos. Con el detalle que informa el contador arma el libro de remuneraciones
        de cada mes y carga los pagos como egresos por pagar del gasto común. Las liquidaciones firmadas se adjuntan como respaldo en cada egreso.
      </p>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-texto-suave">Trabajadores activos</p>
          <p className="mt-1 text-2xl font-semibold">{activos.length}</p>
        </Card>
        <Card>
          <p className="text-sm text-texto-suave">Costo mensual informado</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{$(mensual)}</p>
        </Card>
      </div>

      <Card className="mb-6">
        <h2 className="mb-1 font-bold">Libro de remuneraciones</h2>
        <p className="mb-3 text-sm text-texto-suave">
          Cada mes, la liquidación de cada trabajador con sus haberes, descuentos y líquido. Se escribe a mano o se carga desde la planilla Excel del
          contador; el libro se descarga en PDF y Excel.
        </p>
        {meses.length === 0 ? (
          <Vacio>Aún no hay meses. Abre el mes en Gasto común.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Mes</th>
                <th className="text-right">Liquidaciones</th>
                <th className="text-right">Líquido total</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.id}>
                  <td className="font-semibold">
                    {nombrePeriodo(m.anio, m.mes)} {m.mesCerradoEn && <Insignia>Mes cerrado</Insignia>}
                  </td>
                  <td className="text-right tabular-nums">{m._count.liquidaciones}</td>
                  <td className="text-right tabular-nums">{$(m.liquidaciones.reduce((s, l) => s + Number(l.liquido), 0))}</td>
                  <td className="text-right">
                    <Link href={`/condominios/${id}/remuneraciones/libro/${m.id}`} className="font-semibold text-marca hover:underline">
                      Abrir libro
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>

      {gestiona && (
        <Card className="mb-6">
          <h2 className="mb-1 font-bold">Cargar las remuneraciones del mes</h2>
          <p className="mb-3 text-sm text-texto-suave">
            Crea los egresos por pagar de cada trabajador en el mes abierto que elijas: sueldo líquido, imposiciones (Previred) e impuesto único. Si
            el mes tiene liquidaciones en el libro, usa esas; si no, los montos de referencia de cada trabajador. Si ya estaban cargadas, no se repiten.
          </p>
          {abiertos.length === 0 ? (
            <Vacio>No hay meses abiertos. Abre el mes en Gasto común.</Vacio>
          ) : (
            <FormularioSimple accion={cargarRemuneracionesAccion.bind(null, id)} boton="Cargar remuneraciones" variante="primario">
              <Campo etiqueta="Mes">
                <Select name="periodoId" defaultValue={abiertos[0].id}>
                  {abiertos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {nombrePeriodo(p.anio, p.mes)}
                    </option>
                  ))}
                </Select>
              </Campo>
            </FormularioSimple>
          )}
        </Card>
      )}

      <Card className="mb-6">
        <h2 className="mb-3 font-bold">Personal</h2>
        {trabajadores.length === 0 ? (
          <Vacio>Aún no hay trabajadores registrados.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cargo</th>
                <th>Contrato</th>
                <th className="text-right">Líquido de referencia</th>
                <th className="text-right">Imposiciones de referencia</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {trabajadores.map((t) => (
                <tr key={t.id} className={t.activo ? "" : "text-texto-suave"}>
                  <td>
                    <span className="font-semibold">{t.nombre}</span>
                    {t.rut && <span className="block text-xs text-texto-suave">RUT {t.rut}</span>}
                  </td>
                  <td>{t.cargo}</td>
                  <td className="text-xs">
                    {t.tipoContrato ? CONTRATOS[t.tipoContrato] : <span className="text-texto-suave">Sin dato</span>}
                    {t.fechaIngreso && <span className="block text-texto-suave">Desde {formatoFecha(t.fechaIngreso)}</span>}
                  </td>
                  <td className="text-right tabular-nums">{$(t.liquido)}</td>
                  <td className="text-right tabular-nums">{$(t.imposiciones)}</td>
                  <td>
                    {!t.activo && <Insignia>De baja</Insignia>}
                    {gestiona && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-sm font-semibold text-marca">Cambiar</summary>
                        <div className="mt-2 w-72 max-w-full space-y-3">
                          <FormularioSimple accion={cambiarTrabajadorAccion.bind(null, id, t.id)} boton="Guardar datos">
                            <input type="hidden" name="datosLibro" value="1" />
                            <Campo etiqueta="Nombre">
                              <Input name="nombre" defaultValue={t.nombre} required />
                            </Campo>
                            <Campo etiqueta="Cargo">
                              <Input name="cargo" defaultValue={t.cargo} required />
                            </Campo>
                            <DatosLibro t={t} />
                          </FormularioSimple>
                          <FormularioSimple accion={cambiarTrabajadorAccion.bind(null, id, t.id)} boton="Guardar montos">
                            <Campo etiqueta="Sueldo líquido">
                              <Input name="liquido" inputMode="numeric" defaultValue={Number(t.liquido)} required />
                            </Campo>
                            <Campo etiqueta="Imposiciones y leyes sociales">
                              <Input name="imposiciones" inputMode="numeric" defaultValue={Number(t.imposiciones)} />
                            </Campo>
                          </FormularioSimple>
                          <FormularioSimple accion={cambiarTrabajadorAccion.bind(null, id, t.id)} boton={t.activo ? "Dar de baja" : "Reactivar"} variante={t.activo ? "peligro" : "secundario"}>
                            <input type="hidden" name="activo" value={t.activo ? "0" : "1"} />
                          </FormularioSimple>
                        </div>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>

      {gestiona && (
        <Card className="mb-6">
          <h2 className="mb-3 font-bold">Agregar trabajador</h2>
          <FormularioSimple accion={crearTrabajadorAccion.bind(null, id)} boton="Agregar" variante="primario">
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta="Nombre">
                <Input name="nombre" required />
              </Campo>
              <Campo etiqueta="Cargo">
                <Input name="cargo" placeholder="Conserje, aseo, mantención…" required />
              </Campo>
              <Campo etiqueta="Sueldo líquido mensual">
                <Input name="liquido" inputMode="numeric" placeholder="650.000" required />
              </Campo>
              <Campo etiqueta="Imposiciones y leyes sociales">
                <Input name="imposiciones" inputMode="numeric" placeholder="180.000" />
              </Campo>
              <DatosLibro />
            </div>
            <p className="text-xs text-texto-suave">Los montos son de referencia: el libro de cada mes usa la liquidación del contador.</p>
          </FormularioSimple>
        </Card>
      )}

      <Card>
        <h2 className="mb-3 font-bold">Últimas remuneraciones cargadas</h2>
        {ultimos.length === 0 ? (
          <Vacio>Todavía no se cargan remuneraciones.</Vacio>
        ) : (
          <Tabla>
            <thead>
              <tr>
                <th>Mes</th>
                <th>Detalle</th>
                <th>Trabajador</th>
                <th className="text-right">Monto</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {ultimos.map((g) => (
                <tr key={g.id}>
                  <td>{nombrePeriodo(g.periodo.anio, g.periodo.mes)}</td>
                  <td>
                    <Link href={`/condominios/${id}/egresos/${g.id}`} className="text-marca hover:underline">
                      {g.descripcion}
                    </Link>
                  </td>
                  <td>{g.proveedor}</td>
                  <td className="text-right tabular-nums">{$(g.monto)}</td>
                  <td>{g.estadoPago === "PAGADO" ? <Insignia tono="exito">Pagado</Insignia> : <Insignia tono="alerta">Por pagar</Insignia>}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Card>
    </>
  );
}

/** Datos del trabajador que pide el libro de remuneraciones (todos opcionales). */
function DatosLibro({ t }: { t?: { rut: string | null; fechaIngreso: Date | null; tipoContrato: keyof typeof CONTRATOS | null; afp: string | null; salud: string | null } }) {
  return (
    <>
      <Campo etiqueta="RUT (opcional)">
        <Input name="rut" defaultValue={t?.rut ?? ""} placeholder="12.345.678-5" />
      </Campo>
      <Campo etiqueta="Fecha de ingreso (opcional)">
        <Input name="fechaIngreso" type="date" defaultValue={t?.fechaIngreso?.toISOString().slice(0, 10) ?? ""} />
      </Campo>
      <Campo etiqueta="Tipo de contrato (opcional)">
        <Select name="tipoContrato" defaultValue={t?.tipoContrato ?? ""}>
          <option value="">Sin dato</option>
          {Object.entries(CONTRATOS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Campo>
      <Campo etiqueta="AFP (opcional)">
        <Input name="afp" defaultValue={t?.afp ?? ""} placeholder="Modelo, Habitat, Provida…" />
      </Campo>
      <Campo etiqueta="Salud (opcional)">
        <Input name="salud" defaultValue={t?.salud ?? ""} placeholder="Fonasa o nombre de la isapre" />
      </Campo>
    </>
  );
}
