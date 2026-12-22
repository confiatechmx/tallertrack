import { describe, it, expect } from "vitest";
import {
  parseTireImportRows,
  parseClientImportRows,
  sanitizeImportPhoneMx,
  generateCsvTemplate,
} from "@/lib/bulkImporter";

describe("Importador Masivo CSV/Excel (Onboarding <48h)", () => {
  it("parsea y valida filas de llantas separando validas y errores", () => {
    const res = parseTireImportRows([
      {
        Marca: "Michelin",
        Modelo: "Primacy 4",
        Ancho: "205",
        Perfil: "55",
        Rin: "16",
        Precio: "$2,450",
        Costo: "1720",
        Stock: "8",
        Rack: "RACK-A1",
        DOT: "1225",
      },
      {
        Marca: "Pirelli",
        Modelo: "",
        Ancho: "205",
        Perfil: "55",
        Rin: "16",
        Precio: "2100",
      },
      {
        Marca: "Goodyear",
        Modelo: "Assurance",
        Ancho: "195",
        Perfil: "65",
        Rin: "15",
        Precio: "0",
      },
    ]);

    expect(res.valid).toHaveLength(1);
    expect(res.valid[0].precio_venta).toBe(2450);
    expect(res.valid[0].ubicacion_rack).toBe("RACK-A1");
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0].rowNumber).toBe(3);
  });

  it("parsea clientes sanitizando telefonos mexicanos a +52", () => {
    expect(sanitizeImportPhoneMx("667 123 4567")).toBe("+526671234567");
    const res = parseClientImportRows([
      { Nombre: "Carlos López", Teléfono: "6671234567", Correo: "carlos@demo.mx" },
      { Nombre: "Sin Teléfono", Teléfono: "" },
    ]);

    expect(res.valid).toHaveLength(1);
    expect(res.valid[0].telefono).toBe("+526671234567");
    expect(res.errors).toHaveLength(1);
  });

  it("genera plantillas CSV con encabezados canonicos", () => {
    expect(generateCsvTemplate("llantas")).toContain("marca,modelo_llanta,ancho,perfil,rin");
    expect(generateCsvTemplate("clientes")).toContain("nombre,telefono,correo,rfc");
  });
});
