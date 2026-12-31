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
  backgroundPhoto?: { dataUri: string };
  logo?: { dataUri: string };
}): AvenorDesignDocument {
  const { id, creative, copy, primaryColor, secondaryColor, backgroundPhoto, logo } = input;
  switch (creative.layoutFamily) {
    case "quote-minimal":
      return buildQuoteMinimalDocument({ id, headline: creative.headline, primaryColor, secondaryColor, backgroundPhoto });
    case "cta-banner":
      return buildCtaBannerDocument({ id, headline: creative.headline, cta: copy.cta, primaryColor, secondaryColor, backgroundPhoto, logo });
    case "announcement":
    default:
      return buildAnnouncementDocument({ id, headline: creative.headline, highlight: creative.highlight, primaryColor, secondaryColor, backgroundPhoto, logo });
  }
}
