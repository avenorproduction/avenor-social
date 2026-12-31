import { describe, it, expect } from "vitest";
import { brandDnaSchema } from "./brand-dna";

describe("brandDnaSchema", () => {
  it("acepta un perfil mínimo con solo el nombre", () => {
    const result = brandDnaSchema.safeParse({ name: "Capisto Bienes Raíces" });
    expect(result.success).toBe(true);
  });

  it("rechaza un perfil sin nombre — docs/PRODUCT_SPEC.md: nunca inventar información faltante", () => {
    const result = brandDnaSchema.safeParse({ website: "https://capisto.com.ar" });
    expect(result.success).toBe(false);
  });

  it("rechaza un color de marca que no sea un hex válido", () => {
    const result = brandDnaSchema.safeParse({
      name: "Capisto",
      visual: { primaryColor: "rojo", logoAssetId: null, secondaryColor: null, fontPrimary: null, fontSecondary: null, referenceAssetIds: [] },
    });
    expect(result.success).toBe(false);
  });

  it("acepta listas vacías por default para competitors/forbiddenWords/etc", () => {
    const result = brandDnaSchema.parse({ name: "Capisto" });
    expect(result.competitors).toEqual([]);
    expect(result.forbiddenWords).toEqual([]);
    expect(result.industry).toBe("real_estate");
  });

  it("acepta cualquier rubro, no solo real_estate — SaaS genérico (decisión 2026-12-24)", () => {
    const result = brandDnaSchema.safeParse({ name: "La Parrilla de Juan", industry: "gastronomy" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.industry).toBe("gastronomy");
  });

  it("rechaza un rubro vacío (sigue exigiendo un valor real, no un string vacío)", () => {
    const result = brandDnaSchema.safeParse({ name: "Capisto", industry: "" });
    expect(result.success).toBe(false);
  });

  it("acepta un sitio web sin protocolo (bug real encontrado en uso 2026-12-30) agregando https:// solo", () => {
    const result = brandDnaSchema.safeParse({ name: "Capisto", website: "capistobienesraices.com.ar" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.website).toBe("https://capistobienesraices.com.ar");
  });
});
