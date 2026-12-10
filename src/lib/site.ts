export const SITE_NAME = "Remittance Rate Comparator";

export const SITE_DESCRIPTION =
  "Compare live money transfer rates to Bangladesh and Pakistan from the UK, eurozone, US and Canada, best rate first: Remitly, Wise, Taptap Send, LemFi, Western Union, Ria and more.";

/** Canonical origin. Vercel sets VERCEL_PROJECT_PRODUCTION_URL; NEXT_PUBLIC_SITE_URL overrides it for a custom domain. */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

/**
 * NOINDEX=1 keeps search engines out: robots.txt disallows everything, the sitemap is empty, and every
 * response says noindex. For a private copy behind Vercel Authentication, in case that protection is
 * ever switched off. Read at build time, so redeploy after changing it.
 */
export const NOINDEX = /^(1|true|yes)$/i.test(process.env.NOINDEX?.trim() ?? "");

export const REPO_URL = "https://github.com/mmarifat/__remittance_rate_comparator";

export const AUTHOR = {
  name: "Md Minhaz Ahamed Rifat",
  github: "https://github.com/mmarifat",
  linkedin: "https://www.linkedin.com/in/mmarifat6/",
};
