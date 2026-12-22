import { PantallaIngreso } from "@/app/login/pantalla-ingreso";
import { confirmarConCodigoCorreo, reenviarCodigoCorreo } from "@/app/crear-cuenta/actions";
import { CodigoCorreoForm } from "@/app/crear-cuenta/formularios";

// PILOTO-001: confirmar el correo de una cuenta nueva escribiendo el código de 6 números que llegó
// por correo (o que entregó la administración). Se llega aquí desde el correo o al intentar ingresar
// sin haber confirmado.
export default async function VerificarCodigoPage({ searchParams }: PageProps<"/verificar">) {
  const { correo, enviado, residente, sincorreo } = await searchParams;
  const correoTexto = typeof correo === "string" ? correo : undefined;
  return (
    <PantallaIngreso
      publico={residente ? "residentes" : "administracion"}
      titulo="Confirma tu cuenta"
      aviso={enviado ? `Te enviamos un código nuevo${correoTexto ? ` a ${correoTexto}` : ""}. Usa siempre el último que llegue.` : undefined}
      descripcion={
        sincorreo
          ? "Aún no confirmas tu correo y el envío de correos no está activo. Pide tu código de 6 números a la administración de tu comunidad (o a quien te dio el código de acceso) y escríbelo aquí."
          : "Escribe el código de 6 números que te enviamos por correo al crear tu cuenta."
      }
      pie={[
        { texto: "¿Ya confirmaste?", enlace: "Ingreso de residentes", href: "/login/residentes" },
        { texto: "¿Administras comunidades?", enlace: "Ingreso de administración", href: "/login" },
      ]}
    >
      <CodigoCorreoForm accion={confirmarConCodigoCorreo} reenviar={reenviarCodigoCorreo} correoInicial={correoTexto} />
    </PantallaIngreso>
  );
}
