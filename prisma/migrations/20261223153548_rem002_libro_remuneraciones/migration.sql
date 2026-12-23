-- CreateEnum
CREATE TYPE "TipoContrato" AS ENUM ('INDEFINIDO', 'PLAZO_FIJO', 'POR_OBRA');

-- AlterTable
ALTER TABLE "Trabajador" ADD COLUMN     "afp" TEXT,
ADD COLUMN     "fechaIngreso" DATE,
ADD COLUMN     "rut" TEXT,
ADD COLUMN     "salud" TEXT,
ADD COLUMN     "tipoContrato" "TipoContrato";

-- CreateTable
CREATE TABLE "LiquidacionSueldo" (
    "id" TEXT NOT NULL,
    "administradoraId" TEXT NOT NULL,
    "condominioId" TEXT NOT NULL,
    "periodoId" TEXT NOT NULL,
    "trabajadorId" TEXT NOT NULL,
    "cargo" TEXT NOT NULL,
    "diasTrabajados" INTEGER NOT NULL DEFAULT 30,
    "sueldoBase" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "gratificacion" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "horasExtra" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "bonosImponibles" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "colacion" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "movilizacion" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "otrosNoImponibles" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "afp" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "salud" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "seguroCesantia" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "impuestoUnico" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "otrosDescuentos" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "aportesEmpleador" DECIMAL(14,0) NOT NULL DEFAULT 0,
    "totalImponible" DECIMAL(14,0) NOT NULL,
    "totalHaberes" DECIMAL(14,0) NOT NULL,
    "totalDescuentos" DECIMAL(14,0) NOT NULL,
    "liquido" DECIMAL(14,0) NOT NULL,
    "observaciones" TEXT,
    "creadoPor" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoPor" TEXT NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiquidacionSueldo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LiquidacionSueldo_condominioId_idx" ON "LiquidacionSueldo"("condominioId");

-- CreateIndex
CREATE UNIQUE INDEX "LiquidacionSueldo_periodoId_trabajadorId_key" ON "LiquidacionSueldo"("periodoId", "trabajadorId");

-- AddForeignKey
ALTER TABLE "LiquidacionSueldo" ADD CONSTRAINT "LiquidacionSueldo_periodoId_fkey" FOREIGN KEY ("periodoId") REFERENCES "Periodo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiquidacionSueldo" ADD CONSTRAINT "LiquidacionSueldo_trabajadorId_fkey" FOREIGN KEY ("trabajadorId") REFERENCES "Trabajador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Montos coherentes: no negativos, días 0-31 y totales que cuadran con los montos.
ALTER TABLE "LiquidacionSueldo" ADD CONSTRAINT "LiquidacionSueldo_montos_validos" CHECK (
  "diasTrabajados" BETWEEN 0 AND 31
  AND LEAST("sueldoBase", "gratificacion", "horasExtra", "bonosImponibles", "colacion", "movilizacion", "otrosNoImponibles",
            "afp", "salud", "seguroCesantia", "impuestoUnico", "otrosDescuentos", "aportesEmpleador") >= 0
  AND "totalImponible" = "sueldoBase" + "gratificacion" + "horasExtra" + "bonosImponibles"
  AND "totalHaberes" = "totalImponible" + "colacion" + "movilizacion" + "otrosNoImponibles"
  AND "totalDescuentos" = "afp" + "salud" + "seguroCesantia" + "impuestoUnico" + "otrosDescuentos"
  AND "liquido" = "totalHaberes" - "totalDescuentos"
  AND "totalHaberes" > 0
  AND "liquido" >= 0
);
