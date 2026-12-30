import { describe, expect, test } from "bun:test";
import { providerIcon } from "../../src/section/view/icons.ts";
import { renderProviderStatus } from "../../src/section/view/providers.ts";
import { bridgeProviderFixture } from "../fixtures/bridge.ts";

describe("provider icons", () => {
  test("Azure observation and allocation use a cloud icon in Quotas and settings", () => {
    for (const kind of ["azure-foundry", "azure-allocation"] as const) {
      expect(providerIcon(kind)).toContain('class="quota-cloud-mark"');
      expect(providerIcon(kind)).not.toBe(providerIcon("tavily"));
    }
    const settings = renderProviderStatus({
      version: 1, generatedAt: new Date(0).toISOString(),
      providers: [bridgeProviderFixture(6), bridgeProviderFixture(7)],
    });
    expect(settings.match(/quota-cloud-mark/g)).toHaveLength(2);
    expect(settings).not.toContain("quota-tavily-mark");
  });
  test("Exa uses the four foreground facets without the enclosing shape", () => {
    const icon = providerIcon("exa");
    expect(icon).toContain('class="quota-exa-mark"');
    expect(icon).toContain('fill="currentColor"');
    const path = icon.match(/<path d="([^"]+)"/)?.[1];
    expect(path?.match(/M/g)).toHaveLength(4);
    expect(path).not.toContain("M150.5 14.1064");
  });

  test("OpenCode uses the two-tone brand mark", () => {
    for (const kind of ["opencode-go", "opencode-zen"] as const) {
      const icon = providerIcon(kind);
      expect(icon).toContain('viewBox="0 0 300 300"');
      expect(icon).toContain('d="M180 240H60V120H180V240Z"');
      expect(icon).toContain('d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z"');
      expect(icon).toContain('opacity=".45"');
      expect(icon).not.toContain("M22 24H2V0h20z");
    }
  });
});
