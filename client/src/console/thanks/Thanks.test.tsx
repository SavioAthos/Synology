import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Thanks } from "./Thanks";

// PS5Upload Fork by Savio: the console's Dona page (PayPal of Savio Patruno).
describe("Dona on the console", () => {
  it("draws the PayPal and GitHub codes on the page (no network, nothing leaves Minion)", () => {
    const html = renderToStaticMarkup(<Thanks />);
    expect((html.match(/class="cw-thanks-qr"/g) ?? []).length).toBe(2);
    expect(html).toContain("paypal.me/saviopatruno");
    expect(html).toContain("Created by Savio");
    expect(html).not.toContain("<a ");
  });
});
