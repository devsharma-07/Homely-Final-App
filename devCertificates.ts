import tls from "node:tls";

type CertificateStore = Partial<Pick<typeof tls, "getCACertificates" | "setDefaultCACertificates">>;

/**
 * Makes the local dev server trust the certificates this computer trusts, not just Node's own list.
 * Antivirus (such as Norton) and some networks inspect HTTPS using their own certificate; without this, every
 * AI request fails with "fetch failed". Certificates are still checked. False if this version of Node can't do it.
 */
export function trustSystemCertificates(store: CertificateStore = tls): boolean {
  if (!store.getCACertificates || !store.setDefaultCACertificates) return false;
  store.setDefaultCACertificates([...new Set([...store.getCACertificates("default"), ...store.getCACertificates("system")])]);
  return true;
}
