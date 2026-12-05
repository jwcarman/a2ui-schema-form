// Every showcase in every kit, the way a person uses it: the same generated forms must render, submit, and come back
// through the host whatever renders them.
import { expect, test, type Page } from "@playwright/test";

const KITS = ["chakra", "chakra-basic", "a2ui", "material3"] as const;
/** Testing the Pages build: the host runs in the page, and the reference server (Node only) isn't there. */
const IN_PAGE = process.env.E2E_PAGES === "1";

/** The badge titles in the log panel, newest first. */
const log = (page: Page) => page.locator(".chakra-badge");
/**
 * Text the form shows, not the log's raw JSON of the same message. The newest log entry is open, and it holds the
 * server's request, form text included: whether it has rendered yet is a race, so plain getByText would match twice
 * at times. Results (a claim number, a server's reply) are only in the log, so those are found with getByText.
 */
const shown = (page: Page, text: string | RegExp) => page.getByText(text).and(page.locator(":not(code)"));

for (const kit of KITS) {
  test.describe(kit, () => {
    test("tool confirmation: approve mints a token, and a changed payload is refused", async ({ page }) => {
      await page.goto(`/?demo=confirm&kit=${kit}`);
      await page.getByRole("button", { name: "Submit claim" }).click();
      await expect(log(page).filter({ hasText: "Host validated, token minted" })).toBeVisible();
      await page.getByRole("button", { name: "Run approved call" }).click();
      await expect(page.getByText(/CLM-2026-004211/)).toBeVisible();
      await page.getByRole("button", { name: "Agent changes the date" }).click();
      await expect(page.getByText(/Refused: the confirmation token doesn't match/)).toBeVisible();
    });

    test("tool confirmation: agent text shows as plain text", async ({ page }) => {
      await page.goto(`/?demo=confirm&kit=${kit}`);
      await expect(shown(page, "Report a vehicle claim")).toBeVisible();
      await expect(page.locator("body")).not.toContainText("\\");
    });

    test("MCP: the Everything server's two-round elicitation completes", async ({ page }) => {
      test.skip(IN_PAGE, "The reference server needs Node; the Pages build has only Claims Desk.");
      await page.goto(`/?demo=mcp&kit=${kit}`);
      await page.getByRole("button", { name: "trigger-multi-step-elicitation" }).click();
      await expect(shown(page, "What is your name?")).toBeVisible();
      await page.locator("input:not([type=checkbox]):not([type=radio])").first().fill("Ada");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(shown(page, "Thanks, Ada. Which color do you like best?").first()).toBeVisible();
      await page.getByText("green", { exact: true }).first().click();
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(log(page).filter({ hasText: /^result$/ })).toBeVisible();
      await expect(page.getByText(/Ada's favorite color is green/)).toBeVisible();
    });

    test("MCP: every form shape the spec allows submits", async ({ page }) => {
      test.skip(IN_PAGE, "The reference server needs Node; the Pages build has only Claims Desk.");
      await page.goto(`/?demo=mcp&kit=${kit}`);
      await page.getByRole("button", { name: /^trigger-elicitation-request/ }).click();
      await expect(shown(page, "Everything Reference Server needs your input")).toBeVisible();
      await page.locator("input:not([type=checkbox]):not([type=radio])").first().fill("Ada");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(page.getByText(/User provided the requested information/)).toBeVisible();
    });

    test("MCP: Claims Desk asks for what the agent didn't know, then files", async ({ page }) => {
      await page.goto(`/?demo=mcp&kit=${kit}`);
      await page.getByRole("button", { name: /Claims Desk/ }).click();
      await page.getByRole("button", { name: "file_claim" }).click();
      await expect(shown(page, /I still need: policy number, date of loss/).first()).toBeVisible();
      await page.locator("input:not([type=checkbox]):not([type=radio])").first().fill("POL-123456");
      await page.locator("input[type=date]").first().fill("2026-12-01");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(page.getByText(/Filed CLM-2026-\d{6} for policy POL-123456/).first()).toBeVisible();
    });

    test("MCP: declining is reported to the server", async ({ page }) => {
      await page.goto(`/?demo=mcp&kit=${kit}`);
      await page.getByRole("button", { name: /Claims Desk/ }).click();
      await page.getByRole("button", { name: "file_claim" }).click();
      await page.getByRole("button", { name: "Reject" }).click();
      await expect(page.getByText(/Not filed: the user chose decline/).first()).toBeVisible();
    });
  });
}
