// The portal's disclaimer: one place to edit. Shown in short in every page's footer and in full at /disclaimer.
//
// STATUS: DRAFT, written as a starting point at the owner's request (16 Dec 2026). It is NOT legal advice and
// makes no claim about licences or regulators. The owner must have it reviewed and approved by their compliance
// adviser before any client gets a login. When it is approved, set DISCLAIMER_STATUS to "approved": that removes
// the DRAFT markings. Text in [square brackets] must be filled in by the owner or the adviser.

export const DISCLAIMER_STATUS: "draft" | "approved" = "draft";
export const DISCLAIMER_UPDATED = "2026-12-16"; // update when the wording changes

export const DISCLAIMER_SHORT =
  "This portal is provided to Nexus account holders for information only. It is not an offer, a solicitation, " +
  "or investment, legal or tax advice. Figures are calculated from Nexus's records, may be corrected, and do not " +
  "replace your agreement or any formal statement. Your capital may be at risk.";

export const DISCLAIMER_SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "Information only",
    body: [
      "This portal lets Nexus account holders see their own capital account: money paid in, withdrawals, interest " +
        "and interest payouts. It is provided for information only.",
      "Nothing on this portal is an offer to sell, or a solicitation of an offer to buy, any investment or service, " +
        "and nothing on it is investment, financial, legal, accounting or tax advice. You should take your own " +
        "professional advice before making any decision.",
    ],
  },
  {
    title: "Your agreement comes first",
    body: [
      "Your rights and obligations, including the interest rate, when interest is paid and how capital is repaid, " +
        "are set out in your agreement with Nexus. If anything on this portal differs from your agreement or from a " +
        "formal statement issued to you, the agreement and the formal statement apply.",
    ],
  },
  {
    title: "How the figures are worked out",
    body: [
      "Balances are capital paid in minus withdrawals, from the entries Nexus has recorded. Interest is calculated by " +
        "the portal on the daily capital balance at your rate, using the method stated on your account page, and is " +
        "rounded to the cent each month. Interest payouts are shown separately and do not change your capital balance.",
      "Figures are shown as of the date stated on each page. Entries may be corrected after they are made; a " +
        "correction is shown as a separate entry, never by changing the original. A figure shown as “—” could not be " +
        "calculated and is not zero.",
      "The effective return shown is a calculation over the days your capital has been held. It is not a forecast " +
        "and does not indicate future returns.",
    ],
  },
  {
    title: "Risk",
    body: [
      "Your capital may be at risk. Payment of interest and repayment of capital depend on the terms of your " +
        "agreement and on Nexus meeting its obligations. Past interest payments are not a guide to future payments.",
    ],
  },
  {
    title: "Confidentiality and security",
    body: [
      "The information on this portal is confidential to you. Keep your password and authenticator app secure and " +
        "do not share your login. Nexus will never ask for your password or authenticator code. If you think someone " +
        "else has used your login, contact Nexus straight away.",
    ],
  },
  {
    title: "Your data",
    body: [
      "Nexus uses your name, email address and account records to run this portal and to keep a record of sign-ins " +
        "and changes for security. [How personal data is handled, kept and deleted: to be set out in a privacy notice " +
        "approved by your compliance adviser.]",
    ],
  },
  {
    title: "Availability",
    body: [
      "Nexus aims to keep the portal available but does not guarantee that it will always be available or free of " +
        "errors. Access may be suspended for maintenance or security reasons.",
    ],
  },
  {
    title: "Contact and governing law",
    body: [
      "Questions about your account: [contact email or phone, to be added].",
      "[Governing law and any regulatory statement: to be confirmed by your compliance adviser.]",
    ],
  },
];
