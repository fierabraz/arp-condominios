import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { BotonDocumento, Card, Insignia, PageHeader } from "@/components/ui";
import { FormularioSimple } from "@/components/formulario-simple";
import { FormularioLiquidacion } from "@/components/formulario-liquidacion";
import { nombrePeriodo } from "@/lib/cobro";
import { puede } from "@/lib/permisos";
import { MONTOS_EN_CERO, montosDe } from "@/lib/liquidaciones";
import { condominioVisible } from "../../../../condominio-actual";
import { borrarLiquidacionAccion, guardarLiquidacionAccion } from "../../../../../remuneraciones-actions";

// REM-002 · Liquidación de un trabajador en un mes: se escribe o corrige con los montos del contador.

export default async function LiquidacionPage({ params }: PageProps<"/condominios/[id]/remuneraciones/libro/[periodoId]/[trabajadorId]">) {
  const { id, periodoId, trabajadorId } = await params;
  const { usuario, administradoraId } = await condominioVisible(id);
  const [periodo, trabajador] = await Promise.all([
    db.periodo.findFirst({ where: { id: periodoId, condominioId: id, administradoraId }, select: { id: true, anio: true, mes: true, mesCerradoEn: true } }),
    db.trabajador.findFirst({ where: { id: trabajadorId, condominioId: id, administradoraId } }),
  ]);
  if (!periodo || !trabajador) notFound();
  const [liquidacion, anterior, cargado] = await Promise.all([
    db.liquidacionSueldo.findUnique({ where: { periodoId_trabajadorId: { periodoId, trabajadorId } } }),
    // Sugerencia: la liquidación más reciente de un mes anterior.
    db.liquidacionSueldo.findFirst({
      where: { trabajadorId, administradoraId, periodo: { OR: [{ anio: { lt: periodo.anio } }, { anio: periodo.anio, mes: { lt: periodo.mes } }] } },
      orderBy: [{ periodo: { anio: "desc" } }, { periodo: { mes: "desc" } }],
      include: { periodo: { select: { anio: true, mes: true } } },
    }),
    db.gasto.findFirst({ where: { periodoId, trabajadorId }, select: { id: true } }),
  ]);
  const mes = nombrePeriodo(periodo.anio, periodo.mes);
  const editable = puede(usuario, "propiedad.administrar", id) && !periodo.mesCerradoEn && !cargado;
  const base = `/condominios/${id}/remuneraciones/libro/${periodoId}`;
  const fuente = liquidacion ?? anterior;
  const inicial = fuente ? montosDe(fuente) : MONTOS_EN_CERO;
  const origen = !liquidacion && anterior ? `la liquidación de ${nombrePeriodo(anterior.periodo.anio, anterior.periodo.mes).toLowerCase()}` : null;

  return (
    <>
      <PageHeader
        titulo={`Liquidación de ${trabajador.nombre}`}
        descripcion={
          <>
            <Link href={base} className="text-marca hover:underline">
              Libro de {mes.toLowerCase()}
            </Link>{" "}
            · {liquidacion?.cargo ?? trabajador.cargo}
            {trabajador.rut ? ` · RUT ${trabajador.rut}` : ""}
          </>
        }
        acciones={liquidacion && <BotonDocumento href={`${base}/${trabajadorId}/documento`}>Liquidación en PDF</BotonDocumento>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {liquidacion ? <Insignia tono="exito">Registrada</Insignia> : <Insignia tono="alerta">Sin registrar</Insignia>}
        {cargado && <Insignia tono="marca">Ya cargada en egresos</Insignia>}
        {periodo.mesCerradoEn && <Insignia>Mes cerrado</Insignia>}
        {!trabajador.activo && <Insignia>Trabajador de baja</Insignia>}
      </div>
      {cargado && !periodo.mesCerradoEn && (
        <p className="mb-4 rounded-xl bg-alerta-suave px-4 py-3 text-sm text-alerta">
          Esta liquidación ya se cargó como egreso del mes. Para corregirla, primero quita esos egresos (si no están pagados) en Gasto común.
        </p>
      )}
      <Card className="mb-6">
        <FormularioLiquidacion
          accion={guardarLiquidacionAccion.bind(null, id, periodoId, trabajadorId)}
          inicial={inicial}
          diasIniciales={liquidacion?.diasTrabajados ?? 30}
          observacionesIniciales={liquidacion?.observaciones}
          origen={origen}
          soloLectura={!editable}
        />
      </Card>
      {editable && liquidacion && (
        <Card>
          <h2 className="mb-1 font-bold">Quitar la liquidación</h2>
          <p className="mb-3 text-sm text-texto-suave">Úsalo si se registró por error. Queda en el registro de cambios.</p>
          <FormularioSimple accion={borrarLiquidacionAccion.bind(null, id, periodoId, trabajadorId)} boton="Quitar liquidación" variante="peligro" />
        </Card>
      )}
    </>
  );
}
