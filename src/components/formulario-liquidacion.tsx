"use client";

// REM-002 · Formulario de la liquidación de un trabajador en un mes. Muestra los totales mientras se
// escribe y no borra lo escrito si hay que corregir algo (los montos los informa el contador).

import { useActionState, useState } from "react";
import { Boton, Campo, Input, Mensaje } from "@/components/ui";
import type { EstadoForm } from "@/lib/forms";
import { camposDe, GRUPOS, MONTOS_EN_CERO, totalesLiquidacion, type ClaveMonto, type GrupoLiquidacion, type Montos } from "@/lib/liquidaciones";

const pesos = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
const aNumero = (s: string) => Number(s.replace(/[^\d]/g, "") || 0);
const conPuntos = (n: number) => (n ? n.toLocaleString("es-CL") : "");

export function FormularioLiquidacion({
  accion,
  inicial,
  diasIniciales,
  observacionesIniciales,
  origen,
  soloLectura,
}: {
  accion: (e: EstadoForm, f: FormData) => Promise<EstadoForm>;
  inicial: Montos;
  diasIniciales: number;
  observacionesIniciales?: string | null;
  /** De dónde salen los montos sugeridos (p. ej. «la liquidación de octubre»), si no hay una guardada. */
  origen?: string | null;
  soloLectura?: boolean;
}) {
  const [estado, enviar, pendiente] = useActionState(accion, {});
  const [valores, setValores] = useState<Record<ClaveMonto, string>>(
    () => Object.fromEntries(Object.entries(inicial).map(([k, v]) => [k, conPuntos(v)])) as Record<ClaveMonto, string>,
  );
  // Controlados: React limpia el formulario tras cada envío y no debe perderse lo escrito si hay un error.
  const [dias, setDias] = useState(String(diasIniciales));
  const [control, setControl] = useState("");
  const [obs, setObs] = useState(observacionesIniciales ?? "");
  const montos = Object.fromEntries(Object.keys(MONTOS_EN_CERO).map((k) => [k, aNumero(valores[k as ClaveMonto] ?? "")])) as Montos;
  const t = totalesLiquidacion(montos);
  const errores = Object.values(estado.errores ?? {}).flat().filter(Boolean) as string[];

  const grupo = (g: GrupoLiquidacion, total?: [string, number]) => (
    <fieldset className="rounded-xl border border-borde p-4">
      <legend className="px-1 text-sm font-bold text-turquesa-oscuro">{GRUPOS[g]}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {camposDe(g).map((c) => (
          <Campo key={c.clave} etiqueta={c.etiqueta}>
            <Input
              name={c.clave}
              inputMode="numeric"
              placeholder="0"
              value={valores[c.clave]}
              readOnly={soloLectura}
              onChange={(e) => setValores((v) => ({ ...v, [c.clave]: e.target.value }))}
              onBlur={(e) => setValores((v) => ({ ...v, [c.clave]: conPuntos(aNumero(e.target.value)) }))}
            />
          </Campo>
        ))}
      </div>
      {total && (
        <p className="mt-3 flex justify-between border-t border-borde pt-2 text-sm font-semibold">
          <span>{total[0]}</span>
          <span className="tabular-nums">{pesos(total[1])}</span>
        </p>
      )}
    </fieldset>
  );

  return (
    <form action={enviar} className="space-y-4">
      {origen && !soloLectura && (
        <p className="rounded-xl bg-marca-suave px-4 py-2 text-sm text-marca">Montos sugeridos de {origen}. Revísalos con la liquidación del contador antes de guardar.</p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {grupo("IMPONIBLE", ["Total imponible", t.totalImponible])}
        {grupo("NO_IMPONIBLE", ["Total no imponible", t.totalNoImponible])}
        {grupo("DESCUENTO", ["Total descuentos", t.totalDescuentos])}
        {grupo("EMPLEADOR")}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo etiqueta="Días trabajados">
          <Input name="diasTrabajados" type="number" min={0} max={31} value={dias} onChange={(e) => setDias(e.target.value)} readOnly={soloLectura} />
        </Campo>
        {!soloLectura && (
          <Campo etiqueta="Líquido según la liquidación (control, opcional)">
            <Input name="liquidoInformado" inputMode="numeric" placeholder="Para comprobar que cuadra" value={control} onChange={(e) => setControl(e.target.value)} />
          </Campo>
        )}
        <Campo etiqueta="Observaciones (opcional)">
          <Input name="observaciones" maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} readOnly={soloLectura} placeholder="Licencia, finiquito, anticipo…" />
        </Campo>
      </div>

      <div className="grid gap-2 rounded-xl bg-turquesa-suave/60 p-4 text-sm sm:grid-cols-4">
        <Total etiqueta="Total haberes" valor={pesos(t.totalHaberes)} />
        <Total etiqueta="Total descuentos" valor={pesos(t.totalDescuentos)} />
        <Total etiqueta="Líquido a pagar" valor={pesos(t.liquido)} fuerte peligro={t.liquido < 0} />
        <Total etiqueta="Costo para la comunidad" valor={pesos(t.costoEmpleador)} />
      </div>

      {!soloLectura && (
        <>
          <Mensaje texto={estado.ok ? estado.mensaje : [estado.mensaje, ...errores].filter(Boolean).join(" ") || undefined} tipo={estado.ok ? "ok" : "error"} />
          <Boton type="submit" disabled={pendiente}>
            {pendiente ? "Guardando…" : "Guardar liquidación"}
          </Boton>
        </>
      )}
    </form>
  );
}

function Total({ etiqueta, valor, fuerte, peligro }: { etiqueta: string; valor: string; fuerte?: boolean; peligro?: boolean }) {
  return (
    <div>
      <p className="text-texto-suave">{etiqueta}</p>
      <p className={`tabular-nums ${fuerte ? "text-lg font-bold" : "font-semibold"} ${peligro ? "text-peligro" : "text-turquesa-oscuro"}`}>{valor}</p>
    </div>
  );
}
