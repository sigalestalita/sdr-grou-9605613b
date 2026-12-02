import { describe, expect, it } from "vitest";
import { rastrearLinksHtml } from "./render";

describe("rastrearLinksHtml", () => {
  it("manda ao rastreio a URL real, sem o &amp; do HTML", () => {
    const destinos: string[] = [];
    rastrearLinksHtml(
      '<a href="https://applumi.io/?utm_source=grou&amp;utm_medium=email&amp;utm_content=a">ir</a>',
      (u) => {
        destinos.push(u);
        return `https://compass.exemplo.invalid/c?u=${encodeURIComponent(u)}`;
      },
    );
    expect(destinos).toEqual(["https://applumi.io/?utm_source=grou&utm_medium=email&utm_content=a"]);
  });
});
