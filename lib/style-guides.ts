import type { CitationStyle } from "@/lib/types";

export const STYLE_LINKS: Record<CitationStyle, { label: string; href: string }[]> = {
  MLA: [
    { label: "MLA Style Center", href: "https://style.mla.org/" },
    {
      label: "Purdue OWL: MLA overview",
      href: "https://owl.purdue.edu/owl/research_and_citation/mla_style/mla_formatting_and_style_guide/mla_formatting_and_style_guide.html",
    },
  ],
  APA: [
    { label: "APA Style", href: "https://apastyle.apa.org/" },
    {
      label: "Purdue OWL: APA overview",
      href: "https://owl.purdue.edu/owl/research_and_citation/apa_style/apa_formatting_and_style_guide/general_format.html",
    },
  ],
  Chicago: [
    {
      label: "Chicago Manual of Style: citation quick guide",
      href: "https://www.chicagomanualofstyle.org/tools_citationguide.html",
    },
    {
      label: "Purdue OWL: Chicago overview",
      href: "https://owl.purdue.edu/owl/research_and_citation/chicago_manual_17th_edition/chicago_manual_of_style_17th_edition.html",
    },
  ],
};
