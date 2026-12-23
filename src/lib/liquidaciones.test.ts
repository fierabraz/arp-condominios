import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { COLUMNAS_PLANILLA, leerPlanillaLibro, MONTOS_EN_CERO, revisarLiquidacion, totalesLibro, totalesLiquidacion, type Montos } from "./liquidaciones";

// Montos ficticios, como los informaría un contador.
const conserje: Montos = {
  ...MONTOS_EN_CERO,
  sueldoBase: 539_000, gratificacion: 134_750, horasExtra: 40_000,
  colacion: 30_000, movilizacion: 25_000,
  afp: 79_412, salud: 49_963, seguroCesantia: 4_283, impuestoUnico: 0, otrosDescuentos: 50_000,
  aportesEmpleador: 35_000,
};

describe("liquidación de sueldo (REM-002)", () => {
  test("totales: imponible, haberes, descuentos, líquido, Previred y costo", () => {
    const t = totalesLiquidacion(conserje);
    assert.equal(t.totalImponible, 713_750);
    assert.equal(t.totalNoImponible, 55_000);
    assert.equal(t.totalHaberes, 768_750);
    assert.equal(t.totalDescuentos, 183_658);
    assert.equal(t.liquido, 585_092);
    assert.equal(t.previred, 79_412 + 49_963 + 4_283 + 35_000);
    assert.equal(t.costoEmpleador, 803_750);
  });

  test("cuadra con el líquido del contador o explica la diferencia", () => {
    assert.deepEqual(revisarLiquidacion({ diasTrabajados: 30, montos: conserje, liquidoInformado: 585_092 }), []);
    const [e] = revisarLiquidacion({ diasTrabajados: 30, montos: conserje, liquidoInformado: 585_000 });
    assert.match(e, /No cuadra/);
    assert.match(e, /diferencia −\$92/);
  });

  test("rechaza montos negativos, con decimales, días fuera de rango, sin haberes o líquido negativo", () => {
    assert.match(revisarLiquidacion({ diasTrabajados: 30, montos: { ...conserje, afp: -1 } }).join(), /Cotización AFP/);
    assert.match(revisarLiquidacion({ diasTrabajados: 30, montos: { ...conserje, salud: 10.5 } }).join(), /sin decimales/);
    assert.match(revisarLiquidacion({ diasTrabajados: 32, montos: conserje }).join(), /0 a 31/);
    assert.match(revisarLiquidacion({ diasTrabajados: 30, montos: MONTOS_EN_CERO }).join(), /no tiene haberes/);
    assert.match(revisarLiquidacion({ diasTrabajados: 30, montos: { ...conserje, otrosDescuentos: 2_000_000 } }).join(), /negativo/);
  });

  test("totales del libro suman cada columna", () => {
    const t = totalesLibro([conserje, { ...MONTOS_EN_CERO, sueldoBase: 500_000, afp: 50_000 }]);
    assert.equal(t.sueldoBase, 1_039_000);
    assert.equal(t.afp, 129_412);
    assert.equal(t.liquido, 585_092 + 450_000);
  });
});

describe("planilla del libro (REM-002)", () => {
  const trabajadores = [
    { id: "t1", rut: "12.345.678-5", nombre: "Conserje Ficticio" },
    { id: "t2", rut: null, nombre: "Aseo Ficticia" },
  ];
  const titulos = COLUMNAS_PLANILLA.map((c) => c.titulo);
  const fila = (rut: string, nombre: string, valores: Record<string, unknown>) => COLUMNAS_PLANILLA.map((c) => (c.clave === "rut" ? rut : c.clave === "nombre" ? nombre : (valores[c.clave] ?? null)));

  test("reconoce por RUT (con o sin puntos) y por nombre, en cualquier orden de columnas", () => {
    const hoja = [
      ["Libro de remuneraciones"],
      titulos,
      fila("12345678-5", "otro nombre", { dias: 30, sueldoBase: "$539.000", afp: 53_900, liquidoInformado: 485_100 }),
      fila("", "aseo  ficticia", { dias: 15, sueldoBase: 250_000 }),
      fila("", "Totales", { sueldoBase: 789_000 }),
    ];
    const r = leerPlanillaLibro(hoja, trabajadores);
    assert.deepEqual(r.errores, []);
    assert.equal(r.filas.length, 2);
    assert.equal(r.filas[0].trabajadorId, "t1");
    assert.equal(r.filas[0].datos.montos.sueldoBase, 539_000);
    assert.equal(r.filas[1].trabajadorId, "t2");
    assert.equal(r.filas[1].datos.diasTrabajados, 15);
  });

  test("todo o nada: un trabajador desconocido, repetido o que no cuadra detiene la carga", () => {
    const hoja = [
      titulos,
      fila("12.345.678-5", "Conserje Ficticio", { sueldoBase: 500_000, liquidoInformado: 400_000 }),
      fila("11.111.111-1", "Nadie", { sueldoBase: 1 }),
      fila("", "Aseo Ficticia", { sueldoBase: 250_000, afp: "abc" }),
    ];
    const r = leerPlanillaLibro(hoja, trabajadores);
    assert.equal(r.filas.length, 0);
    assert.equal(r.errores.length, 3);
    assert.match(r.errores[0].mensaje, /No cuadra/);
    assert.match(r.errores[1].mensaje, /No hay un trabajador/);
    assert.match(r.errores[2].mensaje, /Cotización AFP/);
    const repetido = leerPlanillaLibro([titulos, fila("", "Aseo Ficticia", { sueldoBase: 1 }), fila("", "Aseo Ficticia", { sueldoBase: 1 })], trabajadores);
    assert.match(repetido.errores[0].mensaje, /dos veces/);
  });

  test("un RUT registrado no se reemplaza por coincidencia de nombre", () => {
    const r = leerPlanillaLibro([titulos, fila("9.999.999-9", "Conserje Ficticio", { sueldoBase: 1 })], trabajadores);
    assert.match(r.errores[0].mensaje, /No hay un trabajador/);
  });

  test("sin la columna Sueldo base explica qué planilla usar", () => {
    assert.match(leerPlanillaLibro([["RUT", "Nombre"], ["1", "x"]], trabajadores).errores[0].mensaje, /Sueldo base/);
  });
});
