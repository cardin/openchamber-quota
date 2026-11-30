import type { Snapshot } from "../../core/types.ts";
import { renderProviderStatus } from "./providers.ts";

export const renderProviderSection = (snapshot?: Snapshot | null): string =>
  `<section class="quota-settings-section quota-providers-section">
    <div class="quota-section-heading">
      <div>
        <h3>Providers</h3>
        <p class="quota-section-note">Manage provider sign-ins and keys in OpenCode.</p>
      </div>
    </div>
    ${snapshot ? renderProviderStatus(snapshot) : ""}
  </section>`;
