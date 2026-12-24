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
});
