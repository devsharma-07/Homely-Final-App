// @vitest-environment node
import { expect, it, vi } from "vitest";
import { trustSystemCertificates } from "./devCertificates";

it("adds the computer's certificates to Node's own, so antivirus HTTPS inspection doesn't break the AI", () => {
  const setDefaultCACertificates = vi.fn();
  const getCACertificates = (type?: string) => (type === "system" ? ["Norton", "Shared"] : ["Node", "Shared"]);
  expect(trustSystemCertificates({ getCACertificates, setDefaultCACertificates })).toBe(true);
  expect(setDefaultCACertificates).toHaveBeenCalledWith(["Node", "Shared", "Norton"]);
});

it("leaves older versions of Node as they are", () => {
  expect(trustSystemCertificates({})).toBe(false);
});
