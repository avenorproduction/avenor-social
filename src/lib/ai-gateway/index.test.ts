import { describe, it, expect } from "vitest";
import { estimateCost, assertBudget, InsufficientBudgetError } from "./index";
import { selectModel } from "./rules";

describe("selectModel", () => {
  it("usa Haiku (el modelo más barato) para QC, no Sonnet", () => {
    const sel = selectModel({ task: "qc.review", planKey: "professional", remainingBudgetUsd: 100 });
    expect(sel.model).toBe("claude-haiku-5-5");
  });

  it("usa fal.ai/nano-banana-pro para edición de imagen", () => {
    const sel = selectModel({ task: "image.edit", planKey: "essential", remainingBudgetUsd: 100 });
    expect(sel.provider).toBe("fal");
    expect(sel.model).toBe("fal-ai/nano-banana-pro/edit");
  });
});

describe("estimateCost", () => {
  it("calcula el costo correcto para un edit de imagen (precio por unidad)", () => {
    const result = estimateCost({
      task: "image.edit",
      planKey: "professional",
      remainingBudgetUsd: 10,
      estimatedUnits: 3,
      unitType: "image",
    });
    expect(result.estimatedCostUsd).toBeCloseTo(0.15, 5); // 3 imágenes * $0.05
  });

  it("calcula el costo correcto para video por segundo (Kling v3 Pro)", () => {
    const result = estimateCost({
      task: "video.generate",
      planKey: "professional",
      remainingBudgetUsd: 10,
      estimatedUnits: 5,
      unitType: "video_second",
    });
    expect(result.estimatedCostUsd).toBeCloseTo(0.56, 5); // 5s * $0.112/s = $0.56, el mismo precio que avenor-ai documentó para Kling v3 Pro
  });

  it("tira un error claro si no hay precio registrado para esa combinación", () => {
    expect(() =>
      estimateCost({
        task: "director.plan",
        planKey: "professional",
        remainingBudgetUsd: 10,
        estimatedUnits: 1,
        unitType: "video_second", // Sonnet no tiene precio por video_second
      }),
    ).toThrow(/No hay precio registrado/);
  });
});

describe("assertBudget", () => {
  it("no tira nada si el costo entra en el presupuesto", () => {
    expect(() => assertBudget(1.5, 2)).not.toThrow();
  });

  it("tira InsufficientBudgetError si el costo excede el presupuesto restante", () => {
    expect(() => assertBudget(5, 2)).toThrow(InsufficientBudgetError);
  });

  it("el error trae el costo estimado y el presupuesto restante para que la UI los muestre", () => {
    try {
      assertBudget(5, 2);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(InsufficientBudgetError);
      expect((err as InstanceType<typeof InsufficientBudgetError>).estimatedCostUsd).toBe(5);
      expect((err as InstanceType<typeof InsufficientBudgetError>).remainingBudgetUsd).toBe(2);
    }
  });
});
