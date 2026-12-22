# CreditTwin: submission note

**Taksh Ashish Gandhi** · St. Francis Institute of Technology, Mumbai · Full Stack Development, 2027
**Assignment:** Create a solution that helps users improve their credit score.

## What I built

Credit advice often stops at "pay on time and use less of your limit". I wanted to answer the harder question a person faces: *with the money I have, which payment should I make, and what happens if something goes wrong?*

CreditTwin is a web application that tests a card payment before it is made. In my sample, two ways of paying ₹15,000 both show 55% utilisation, but when salary arrives a week late, one leaves a ₹1,500 minimum outstanding and dips into the cash reserve.

A user can:

1. compare payment choices on minimum dues, cash, utilisation and unpaid bills;
2. find the smallest amount to move between cards to fix a risky plan;
3. choose a utilisation goal and date, and see the payment needed, the funding gap and the earliest date;
4. delay salary, add an emergency or slow down posting, and see where the plan breaks;
5. see when waiting is as good as paying early;
6. save a plan and check later observations against it.

It helps a person avoid late payments and manage utilisation, two things that matter to credit health. It does **not** predict or guarantee any change in a credit score.

## How

Next.js, React and strict TypeScript; a calculation engine in integer paise with no framework dependencies; route handlers with Zod validation; PostgreSQL through Prisma; Vitest and Playwright.

## Access

There is **no hosted link**. The application runs locally from the source archive; see README.md. It needs Node.js and PostgreSQL, takes four commands, and opens at http://localhost:3100.

**Reviewer path (about three minutes):** choose "All to Card A" → "Delay the salary and reveal" → "Find the smallest fix" → "Add ₹5,000 emergency" → "Find smallest change" → save a plan under "Schedule" → add the sample observations.

## Limitations

All data is fictional. No bank, card issuer or bureau is connected and no money moves. Reporting dates are estimates from a fixed set of rules. Interest and fees are not modelled. Demo sessions are not user accounts. Tested on Windows in Google Chrome at desktop, tablet and 360 px mobile widths.
