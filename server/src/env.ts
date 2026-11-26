import { config } from "dotenv";

// Resolve from this file so workspace and root commands use the same configuration.
config({ path: new URL("../../.env", import.meta.url), quiet: true });
