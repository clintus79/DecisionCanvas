import { test as base, expect } from "@playwright/test";

// Shared Playwright fixture for e2e/a11y/visual specs: disables CSS
// animations/transitions/caret-blink so screenshots and interaction timing
// are deterministic across runs, independent of system font-rendering
// differences between machines (visual specs additionally pin a webfont via
// this same init script once one is introduced).
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const style = document.createElement("style");
      style.textContent = `
        *, *::before, *::after {
          animation-duration: 0s !important;
          animation-delay: 0s !important;
          transition-duration: 0s !important;
          transition-delay: 0s !important;
          scroll-behavior: auto !important;
          caret-color: transparent !important;
        }
      `;
      document.head.appendChild(style);
    });
    await use(page);
  },
});

export { expect };
