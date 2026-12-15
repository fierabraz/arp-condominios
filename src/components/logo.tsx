import Image from "next/image";
import { MARCA } from "@/lib/marca";

/** Símbolo de la marca: el isotipo de Ayllukuna (cerro y casas), imagen del logo oficial. */
export function SimboloMarca({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <Image
      src={MARCA.simbolo.src}
      width={MARCA.simbolo.ancho}
      height={MARCA.simbolo.alto}
      alt=""
      aria-hidden="true"
      priority
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

/** Nombre de la marca con su tipografía del logo. El texto alternativo lo lee el lector de pantalla. */
function NombreMarca({ className }: { className: string }) {
  return (
    <Image
      src={MARCA.nombreImagen.src}
      width={MARCA.nombreImagen.ancho}
      height={MARCA.nombreImagen.alto}
      alt={MARCA.nombre}
      priority
      className={`w-auto object-contain object-left ${className}`}
    />
  );
}

/** Logo horizontal (símbolo + nombre) para toda la app, con un subtítulo opcional. */
export function Logo({ subtitulo, tamano = "md" }: { subtitulo?: string; tamano?: "md" | "lg" }) {
  return (
    <div className="flex items-center gap-2.5">
      <SimboloMarca className={tamano === "lg" ? "h-12 w-12" : "h-10 w-10"} />
      <div className="min-w-0">
        <NombreMarca className={tamano === "lg" ? "h-7" : "h-5"} />
        {subtitulo && <p className="mt-0.5 truncate text-sm text-texto-suave">{subtitulo}</p>}
      </div>
    </div>
  );
}

/** Logo horizontal completo (como lo entregó la marca), para la pantalla de ingreso. */
export function LogoCompleto({ className = "w-96" }: { className?: string }) {
  return (
    <Image
      src={MARCA.logoCompleto.src}
      width={MARCA.logoCompleto.ancho}
      height={MARCA.logoCompleto.alto}
      alt={MARCA.nombre}
      priority
      className={`h-auto object-contain ${className}`}
    />
  );
}

/** Logo del portal del residente. */
export function LogoResidente() {
  return <Logo />;
}
