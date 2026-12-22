import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import type { TipoToken } from "@/generated/prisma/enums";

export const MINUTOS_VALIDEZ = 60;
/** Días que dura una invitación: el residente puede tardar en verla. */
export const DIAS_INVITACION = 7;
/** PILOTO-001: horas que dura el código (o el enlace) para confirmar el correo de una cuenta nueva. */
export const HORAS_VERIFICACION = 48;
/** PILOTO-001: dígitos del código para confirmar el correo al crear la cuenta. */
export const DIGITOS_CODIGO = 6;
/** Intentos fallidos con un mismo código antes de anularlo (hay que pedir otro). */
export const FALLOS_POR_CODIGO = 5;
/** Solicitudes de enlace permitidas por cuenta en una hora. */
export const SOLICITUDES_POR_HORA = 3;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const VALIDEZ_MS: Record<TipoToken, number> = {
  RECUPERACION: MINUTOS_VALIDEZ * 60_000,
  INVITACION: DIAS_INVITACION * 24 * 3_600_000,
  VERIFICACION: HORAS_VERIFICACION * 3_600_000,
};

/** Crea un enlace de un solo uso; devuelve el token en claro (solo va en el correo o al administrador). */
export async function crearToken(usuarioId: string, tipo: TipoToken = "RECUPERACION") {
  const token = randomBytes(32).toString("base64url");
  await db.tokenRecuperacion.create({
    data: { usuarioId, tipo, tokenHash: hashToken(token), expiraEn: new Date(Date.now() + VALIDEZ_MS[tipo]) },
  });
  return token;
}

/** Token vigente (no usado ni vencido) del tipo pedido, con su usuario, o null. */
export async function tokenVigente(token: string, tipo: TipoToken = "RECUPERACION") {
  const t = await db.tokenRecuperacion.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      usuario: {
        select: {
          id: true,
          nombre: true,
          rol: true,
          administradoraId: true,
          correo: true,
          activo: true,
          correoVerificadoEn: true,
          cargo: true,
        },
      },
    },
  });
  if (!t || t.tipo !== tipo || t.usadoEn || t.expiraEn < new Date() || !t.usuario.activo) return null;
  return t;
}

/**
 * Usa el enlace para guardar la contraseña nueva. Devuelve el usuario, o null si el enlace
 * ya se usó o venció. El enlace se marca como usado antes de cambiar nada, para que dos
 * pestañas no puedan usarlo a la vez.
 */
export async function canjearToken(token: string, tipo: TipoToken, claveNueva: string) {
  const t = await tokenVigente(token, tipo);
  if (!t) return null;
  const ahora = new Date();
  const { count } = await db.tokenRecuperacion.updateMany({
    where: { tokenHash: hashToken(token), usadoEn: null },
    data: { usadoEn: ahora },
  });
  if (count === 0) return null;
  await db.$transaction([
    // claveActualizadaEn cierra las sesiones que estuvieran abiertas con la contraseña anterior.
    // PILOTO-001: el enlace llegó a su correo, así que el correo también queda confirmado.
    db.usuario.update({
      where: { id: t.usuarioId },
      data: {
        claveHash: await bcrypt.hash(claveNueva, 10),
        claveActualizadaEn: ahora,
        correoVerificadoEn: t.usuario.correoVerificadoEn ?? ahora,
      },
    }),
    // Los demás enlaces pendientes de esa cuenta dejan de servir.
    db.tokenRecuperacion.updateMany({ where: { usuarioId: t.usuarioId, usadoEn: null }, data: { usadoEn: ahora } }),
  ]);
  return t.usuario;
}

/** Marca el correo como confirmado y deja sin uso los demás enlaces y códigos de verificación. */
async function marcarVerificado(t: { usuarioId: string; usuario: { correoVerificadoEn: Date | null } }, ahora: Date) {
  await db.$transaction([
    db.usuario.update({ where: { id: t.usuarioId }, data: { correoVerificadoEn: t.usuario.correoVerificadoEn ?? ahora } }),
    db.tokenRecuperacion.updateMany({
      where: { usuarioId: t.usuarioId, tipo: "VERIFICACION", usadoEn: null },
      data: { usadoEn: ahora },
    }),
  ]);
}

/**
 * PILOTO-001: confirma el correo con el enlace de verificación (los enlaces enviados antes de que
 * existiera el código siguen sirviendo). Devuelve el usuario, o null si el enlace ya se usó o venció.
 */
export async function confirmarCorreo(token: string) {
  const t = await tokenVigente(token, "VERIFICACION");
  if (!t) return null;
  const ahora = new Date();
  const { count } = await db.tokenRecuperacion.updateMany({
    where: { tokenHash: hashToken(token), usadoEn: null },
    data: { usadoEn: ahora },
  });
  if (count === 0) return null;
  await marcarVerificado(t, ahora);
  return t.usuario;
}

// ---------------------------------------------------------------------------
// Código de confirmación por correo (6 dígitos)

/**
 * El resumen del código incluye la cuenta: así dos cuentas pueden tener el mismo número sin chocar
 * y el código de una nunca sirve para otra.
 */
export const hashCodigoVerificacion = (usuarioId: string, codigo: string) => hashToken(`verificacion:${usuarioId}:${codigo}`);

/** Crea un código nuevo de 6 dígitos (los enlaces y códigos anteriores dejan de servir) y lo devuelve. */
export async function crearCodigoVerificacion(usuarioId: string) {
  const ahora = new Date();
  await db.tokenRecuperacion.updateMany({
    where: { usuarioId, tipo: "VERIFICACION", usadoEn: null },
    data: { usadoEn: ahora },
  });
  const codigo = String(randomInt(0, 10 ** DIGITOS_CODIGO)).padStart(DIGITOS_CODIGO, "0");
  await db.tokenRecuperacion.create({
    data: {
      usuarioId,
      tipo: "VERIFICACION",
      tokenHash: hashCodigoVerificacion(usuarioId, codigo),
      expiraEn: new Date(ahora.getTime() + VALIDEZ_MS.VERIFICACION),
    },
  });
  return codigo;
}

/** Último código o enlace de verificación sin usar de la cuenta (para contar los intentos fallidos). */
export function verificacionPendiente(usuarioId: string) {
  return db.tokenRecuperacion.findFirst({
    where: { usuarioId, tipo: "VERIFICACION", usadoEn: null, expiraEn: { gt: new Date() } },
    orderBy: { creadoEn: "desc" },
  });
}

/** Deja sin uso los códigos y enlaces pendientes (por ejemplo, tras demasiados intentos fallidos). */
export async function anularVerificaciones(usuarioId: string) {
  await db.tokenRecuperacion.updateMany({
    where: { usuarioId, tipo: "VERIFICACION", usadoEn: null },
    data: { usadoEn: new Date() },
  });
}

/**
 * Confirma el correo con el código. Devuelve true si el código era el vigente de esa cuenta.
 * El código se marca como usado antes de confirmar, para que no sirva dos veces.
 */
export async function confirmarConCodigo(usuarioId: string, codigo: string) {
  const tokenHash = hashCodigoVerificacion(usuarioId, codigo);
  const t = await db.tokenRecuperacion.findUnique({
    where: { tokenHash },
    include: { usuario: { select: { correoVerificadoEn: true, activo: true } } },
  });
  const ahora = new Date();
  if (!t || t.usuarioId !== usuarioId || t.tipo !== "VERIFICACION" || t.usadoEn || t.expiraEn < ahora || !t.usuario.activo) return false;
  const { count } = await db.tokenRecuperacion.updateMany({ where: { tokenHash, usadoEn: null }, data: { usadoEn: ahora } });
  if (count === 0) return false;
  await marcarVerificado(t, ahora);
  return true;
}
