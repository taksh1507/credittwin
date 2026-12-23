# CreditTwin: submission note

**Taksh Ashish Gandhi** · St. Francis Institute of Technology, Mumbai · Full Stack Development, 2027
**Assignment:** Create a solution that helps users improve their credit score.

## What I built

Credit advice often stops at "pay on time and use less of your limit". I wanted to answer the harder question a person faces: *with the money I have, which payment should I make, and what happens if something goes wrong?*

CreditTwin is a web application that turns a person's cash, bills and cards into a plan to protect due dates and use less of their card limits, and tests that plan before any money is paid. In my sample, two ways of paying ₹15,000 both show 55% utilisation, but when salary arrives a week late, one leaves a ₹1,500 minimum outstanding and dips into the cash reserve.

The user answers four short steps, with an optional credit score from their report, and can then:

1. see their credit health and how the plan relates to it;
2. follow a dated payment plan;
3. compare splits and fix a risky one with the smallest change;
4. set a utilisation goal and see whether to pay now or wait;
5. test a late salary or a surprise expense;
6. save the plan, tick off payments, check later statements and record new scores.

It helps a person avoid late payments and manage utilisation, two things that matter to credit health. It does **not** predict or guarantee any change in a credit score.

## How

Next.js, React and strict TypeScript; a calculation engine in integer paise with no framework dependencies; route handlers with Zod validation; PostgreSQL through Prisma; Vitest and Playwright.

## Access

**Live application:** https://credittwin.vercel.app/ (no sign-up; choose "Try demo").

It also runs locally from the source archive; see the README. That needs Node.js and PostgreSQL, takes four commands, and opens at http://localhost:3100.

**Reviewer path (about three minutes):** "Try demo" → read "How this helps your score" → "Stress tests", "Late salary", "Use this fix" → "Simulator", "Split", set Card A to 13501 → "Use this split" → "Improvement plan", "Save plan" → "Mark paid" → "Progress". Then try "Check my credit health" with your own made-up figures.

## Limitations

Sample data is fictional. Scores are typed in from a report. No bank, card issuer or bureau is connected and no money moves. Reporting dates are estimates from a fixed set of rules. Interest and fees are not modelled. Demo sessions are not user accounts. Tested on Windows in Google Chrome at desktop, tablet and 360 px mobile widths.
