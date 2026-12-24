import { buildAnnouncementDocument } from "./announcement";
import { buildQuoteMinimalDocument } from "./quote-minimal";
import { buildCtaBannerDocument } from "./cta-banner";
import type { AvenorDesignDocument } from "../types";
import type { CreativeDirectorOutput, CopywriterOutput } from "../../agents/types";

export function buildDesignDocument(input: {
  id: string;
  creative: CreativeDirectorOutput;
  copy: CopywriterOutput;
  primaryColor: string | null;
  secondaryColor: string | null;
}): AvenorDesignDocument {
  const { id, creative, copy, primaryColor, secondaryColor } = input;
  switch (creative.layoutFamily) {
    case "quote-minimal":
      return buildQuoteMinimalDocument({ id, headline: creative.headline, primaryColor, secondaryColor });
    case "cta-banner":
      return buildCtaBannerDocument({ id, headline: creative.headline, cta: copy.cta, primaryColor, secondaryColor });
    case "announcement":
    default:
      return buildAnnouncementDocument({ id, headline: creative.headline, highlight: creative.highlight, primaryColor, secondaryColor });
  }
}
