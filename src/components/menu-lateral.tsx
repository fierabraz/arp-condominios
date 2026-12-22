"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  Banknote,
  BellRing,
  Briefcase,
  Building,
  Building2,
  ChartLine,
  ChevronDown,
  Home,
  KeyRound,
  Mail,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  Search,
  Settings,
  Star,
  Truck,
  Users,
  X,
  Zap,
  type LucideIcon,
  History,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { FAVORITOS_INICIALES, GRUPOS_MODULOS, TODOS_LOS_MODULOS, rutaModulo, type Modulo } from "@/lib/modulos";

export const ICONOS = {
  edificios: Building2,
  permisos: Lock,
  reportes: ListChecks,
  panel: ChartLine,
  crear: Zap,
  proveedores: Truck,
  personas: Users,
  inicio: Home,
  registro: History,
  correo: Mail,
  asistente: Sparkles,
} satisfies Record<string, LucideIcon>;

const ICONOS_GRUPO: Record<string, LucideIcon> = {
  cobranza: Banknote,
  conserjeria: BellRing,
  finanzas: ChartLine,
  comunidad: Building,
  remuneraciones: Briefcase,
};

export type PropiedadMenu = { id: string; nombre: string };

// Favoritos del menú: preferencia de cada navegador, guardada en localStorage.
const CLAVE_FAVORITOS = "erp-favoritos-modulos";
const avisos = new Set<() => void>();
function leerFavoritos(): string {
  try {
    return localStorage.getItem(CLAVE_FAVORITOS) ?? JSON.stringify(FAVORITOS_INICIALES);
  } catch {
    return JSON.stringify(FAVORITOS_INICIALES);
  }
}
function guardarFavoritos(claves: string[]) {
  try {
    localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify(claves));
  } catch {
    // Sin almacenamiento (modo privado): el cambio dura hasta recargar.
  }
  avisos.forEach((f) => f());
}
function useFavoritos(): [string[], (clave: string) => void] {
  const crudo = useSyncExternalStore(
    (f) => {
      avisos.add(f);
      return () => avisos.delete(f);
    },
    leerFavoritos,
    () => JSON.stringify(FAVORITOS_INICIALES),
  );
  let lista: string[];
  try {
    lista = JSON.parse(crudo);
  } catch {
    lista = FAVORITOS_INICIALES;
  }
  const alternar = (clave: string) =>
    guardarFavoritos(lista.includes(clave) ? lista.filter((c) => c !== clave) : [...lista, clave]);
  return [lista, alternar];
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

export type EnlaceMenu = { href: string; texto: string; icono: keyof typeof ICONOS };

/** Enlace activo: coincidencia exacta, o la sección más específica que contiene la ruta actual. */
function activo(href: string, ruta: string, enlaces: EnlaceMenu[]) {
  if (href === "/") return ruta === "/";
  if (ruta !== href && !ruta.startsWith(href + "/")) return false;
  return !enlaces.some((e) => e.href.length > href.length && (ruta === e.href || ruta.startsWith(e.href + "/")));
}

const claseEnlace = (activo: boolean) =>
  `flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition ${
    activo ? "bg-marca-suave font-semibold text-marca" : "text-texto hover:bg-turquesa-suave/70"
  }`;

function MenuPrincipal({ enlaces, ruta }: { enlaces: EnlaceMenu[]; ruta: string }) {
  return (
    <nav className="flex flex-col gap-1 px-3 pb-3">
      {enlaces.map((e) => {
        const Icono = ICONOS[e.icono];
        const esActivo = activo(e.href, ruta, enlaces);
        return (
          <Link key={e.href} href={e.href} aria-current={esActivo ? "page" : undefined} className={claseEnlace(esActivo)}>
            <Icono size={18} strokeWidth={2.2} className="shrink-0" />
            {e.texto}
          </Link>
        );
      })}
    </nav>
  );
}

function MenuPropiedad({
  propiedad,
  ruta,
  editable,
  volver,
}: {
  propiedad: PropiedadMenu;
  ruta: string;
  editable: boolean;
  volver: boolean;
}) {
  const base = `/condominios/${propiedad.id}`;
  const [busqueda, setBusqueda] = useState("");
  const [favoritos, alternarFavorito] = useFavoritos();
  const esActual = (href: string) => ruta === href || ruta.startsWith(href + "/");
  const grupoActual = GRUPOS_MODULOS.find((g) => g.modulos.some((m) => esActual(rutaModulo(propiedad.id, m))))?.clave;
  const [abiertos, setAbiertos] = useState<string[]>(grupoActual ? [grupoActual] : []);
  // Solo se listan los módulos que ya funcionan; los que vienen van juntos al final.
  const permitidos = (m: Modulo) => editable || !m.soloAdmin;
  const visibles = (m: Modulo) => permitidos(m) && !!m.ruta;
  const proximos = TODOS_LOS_MODULOS.filter((m) => permitidos(m) && !m.ruta);

  const filaModulo = (m: Modulo, sangria = true) => {
    const href = rutaModulo(propiedad.id, m);
    const fav = favoritos.includes(m.clave);
    const actual = esActual(href);
    return (
      <div key={m.clave} className="group flex items-center">
        <Link
          href={href}
          aria-current={actual ? "page" : undefined}
          className={`flex min-h-10 flex-1 items-center rounded-xl py-1.5 pr-2 text-[15px] transition ${sangria ? "pl-11" : "pl-3"} ${
            actual ? "bg-marca-suave font-semibold text-marca" : "text-texto hover:bg-turquesa-suave/70"
          }`}
        >
          {m.texto}
        </Link>
        <button
          type="button"
          onClick={() => alternarFavorito(m.clave)}
          aria-label={fav ? `Quitar ${m.texto} de favoritos` : `Agregar ${m.texto} a favoritos`}
          aria-pressed={fav}
          className={`rounded-lg p-2 ${fav ? "text-amber-500" : "text-texto-suave hover:text-amber-500 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"}`}
        >
          <Star size={15} fill={fav ? "currentColor" : "none"} />
        </button>
      </div>
    );
  };

  const texto = busqueda.trim().toLowerCase();
  const resultados = texto
    ? TODOS_LOS_MODULOS.filter((m) => visibles(m) && m.texto.toLowerCase().includes(texto))
    : [];
  const listaFavoritos = TODOS_LOS_MODULOS.filter((m) => visibles(m) && favoritos.includes(m.clave));

  return (
    <nav className="flex flex-col gap-1 px-3 pb-3">
      {volver && (
        <Link href="/condominios" className="mb-1 flex min-h-9 items-center gap-2 px-3 text-sm text-texto-suave hover:text-texto">
          <ArrowLeft size={15} /> Mis propiedades
        </Link>
      )}
      <p className="px-3 pb-2 text-base font-bold">{propiedad.nombre}</p>
      <label className="mx-1 mb-2 flex min-h-11 items-center gap-2 rounded-xl border border-borde bg-fondo px-3 text-sm focus-within:border-turquesa focus-within:bg-white">
        <Search size={16} className="text-texto-suave" aria-hidden="true" />
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar módulos"
          aria-label="Buscar módulos"
          className="w-full bg-transparent text-base text-texto placeholder:text-texto-suave focus:outline-none md:text-sm"
        />
      </label>

      {texto ? (
        resultados.length ? (
          resultados.map((m) => filaModulo(m, false))
        ) : (
          <p className="px-3 py-2 text-sm text-texto-suave">Sin resultados.</p>
        )
      ) : (
        <>
          {listaFavoritos.length > 0 && (
            <div className="mb-1 border-b border-borde pb-2">
              <p className="flex items-center gap-3 px-3 py-2 text-[15px] font-semibold">
                <Star size={18} className="text-amber-500" fill="currentColor" /> Favoritos
              </p>
              {listaFavoritos.map((m) => filaModulo(m))}
            </div>
          )}
          <Link href={base} aria-current={ruta === base ? "page" : undefined} className={claseEnlace(ruta === base)}>
            <Home size={18} strokeWidth={2.2} /> Panel
          </Link>
          {editable && (
            <Link
              href={`${base}/configuracion`}
              className={claseEnlace(ruta === `${base}/configuracion` || ruta === `${base}/editar`)}
            >
              <Settings size={18} strokeWidth={2.2} /> Configuración
            </Link>
          )}
          {GRUPOS_MODULOS.map((g) => {
            const Icono = ICONOS_GRUPO[g.icono];
            const modulos = g.modulos.filter(visibles);
            if (modulos.length === 0) return null;
            if (modulos.length === 1) {
              const m = modulos[0];
              const href = rutaModulo(propiedad.id, m);
              return (
                <Link key={g.clave} href={href} className={claseEnlace(esActual(href))}>
                  <Icono size={18} strokeWidth={2.2} /> {g.texto}
                </Link>
              );
            }
            const abierto = abiertos.includes(g.clave);
            return (
              <div key={g.clave}>
                <button
                  type="button"
                  aria-expanded={abierto}
                  onClick={() => setAbiertos(abierto ? abiertos.filter((c) => c !== g.clave) : [...abiertos, g.clave])}
                  className={`${claseEnlace(false)} w-full text-left`}
                >
                  <Icono size={18} strokeWidth={2.2} /> {g.texto}
                  <ChevronDown size={16} className={`ml-auto transition ${abierto ? "rotate-180" : ""}`} />
                </button>
                {abierto && <div className="pb-1">{modulos.map((m) => filaModulo(m))}</div>}
              </div>
            );
          })}
          {proximos.length > 0 && (
            <details className="mt-3 rounded-xl border border-borde px-3 py-2 text-sm">
              <summary className="cursor-pointer py-1 text-texto-suave">Próximamente ({proximos.length})</summary>
              <ul className="mt-1 pb-1">
                {proximos.map((m) => (
                  <li key={m.clave}>
                    <Link href={rutaModulo(propiedad.id, m)} className="block rounded-lg px-2 py-1.5 text-texto hover:bg-turquesa-suave/70">
                      {m.texto}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </nav>
  );
}

export function MenuLateral({
  enlaces,
  subtitulo,
  usuario,
  rol,
  cerrarSesion,
  propiedades = [],
  editable = false,
}: {
  propiedades?: PropiedadMenu[];
  editable?: boolean;
  enlaces: EnlaceMenu[];
  subtitulo: string;
  usuario: string;
  rol: string;
  cerrarSesion: () => Promise<void>;
}) {
  const ruta = usePathname();
  const idEnRuta = /^\/condominios\/([^/]+)/.exec(ruta)?.[1];
  const propiedad = propiedades.find((p) => p.id === idEnRuta);
  const [abierto, setAbierto] = useState(false);
  const [rutaAbierta, setRutaAbierta] = useState(ruta);
  // Al navegar, el menú desplegable del celular se cierra solo.
  if (rutaAbierta !== ruta) {
    setRutaAbierta(ruta);
    setAbierto(false);
  }

  return (
    <aside className="sticky top-0 z-30 border-b border-borde bg-white/95 text-texto backdrop-blur md:flex md:h-screen md:w-72 md:shrink-0 md:flex-col md:border-r md:border-b-0">
      <div className="flex h-20 items-center justify-between gap-3 px-5">
        {/* El logo lleva al inicio, como en el portal del residente. */}
        <Link href="/" aria-label="Ir al inicio" className="min-w-0 rounded-xl focus-visible:ring-2 focus-visible:ring-turquesa">
          <Logo subtitulo={subtitulo} />
        </Link>
        <button
          type="button"
          onClick={() => setAbierto(!abierto)}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-borde text-texto hover:bg-turquesa-suave/70 md:hidden"
          aria-label={abierto ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={abierto}
        >
          {abierto ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      <div
        className={`${abierto ? "fixed inset-x-0 bottom-0 top-20 z-40 flex flex-col overflow-y-auto border-t border-borde bg-white" : "hidden"} md:static md:flex md:min-h-0 md:flex-1 md:flex-col md:overflow-visible md:border-0`}
      >
        <div className="md:min-h-0 md:flex-1 md:overflow-y-auto">
        {propiedad ? (
          <MenuPropiedad
            key={propiedad.id}
            propiedad={propiedad}
            ruta={ruta}
            editable={editable}
            volver={propiedades.length > 1 || editable}
          />
        ) : (
          <MenuPrincipal enlaces={enlaces} ruta={ruta} />
        )}
        </div>

        <div className="mt-auto shrink-0 border-t border-borde p-4">
          <div className="flex items-center gap-3 px-2">
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-turquesa-suave text-sm font-bold text-turquesa-oscuro">
              {iniciales(usuario)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{usuario}</span>
              <span className="block text-xs text-texto-suave">{rol}</span>
            </span>
          </div>
          <Link
            href="/contrasena"
            className="mt-3 flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm text-texto hover:bg-turquesa-suave/70"
          >
            <KeyRound size={16} /> Mi perfil y contraseña
          </Link>
          <form action={cerrarSesion}>
            <button className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 text-sm text-texto hover:bg-turquesa-suave/70">
              <LogOut size={16} /> Cerrar sesión
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
