// Identidad de la plataforma en un solo lugar. Para cambiar de marca se edita este
// archivo, los colores de src/app/globals.css (bloque "Marca") y las imágenes de public/marca/.
export const MARCA = {
  nombre: "Ayllukuna",
  descripcion: "Administración de edificios y condominios",
  remitente: "Ayllukuna <no-responder@localhost>",
  // Kit de logo oficial Ayllukuna (CorelDRAW → SVG) entregado por Oscar el 2026-12-15.
  // Los originales están en docs/marca/ayllukuna/; aquí van copias limpias (solo trazos,
  // mismos colores y proporciones). El favicon (src/app/icon.svg) es el isotipo y
  // apple-icon.png se genera desde él.
  simbolo: { src: "/marca/ayllukuna-simbolo.svg", ancho: 620, alto: 500 },
  // Solo la palabra "AYLLUKUNA" del logo, para ponerla junto al isotipo en los encabezados.
  nombreImagen: { src: "/marca/ayllukuna-nombre.svg", ancho: 1000, alto: 121 },
  // Logo horizontal completo (isotipo + AYLLUKUNA + COMUNIDADES), para la pantalla de ingreso.
  logoCompleto: { src: "/marca/ayllukuna-logo.svg", ancho: 1000, alto: 224 },
};
