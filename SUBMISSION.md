# CreditTwin: submission note

**Taksh Ashish Gandhi** · St. Francis Institute of Technology, Mumbai · Full Stack Development, 2027
**Assignment:** Create a solution that helps users improve their credit score.

## What I built

Credit advice often stops at "pay on time and use less of your limit". I wanted to answer the harder question a person faces: *with the money I have, which payment should I make, and what happens if something goes wrong?*

CreditTwin is a web application that tests a card payment before it is made. In my sample, two ways of paying ₹15,000 both show 55% utilisation, but when salary arrives a week late, one leaves a ₹1,500 minimum outstanding and dips into the cash reserve.

The user fills in four short steps and gets one plain answer: what to pay, to which card, and when. Then they can:

1. compare two ways of splitting the same money;
2. fix a risky split with the smallest change, in one tap;
3. choose how much of their card limit to use, by a date, and see what it takes;
4. ask what happens if salary is late or a surprise expense arrives;
5. see whether to pay now or wait;
6. save the plan, tick off payments and check them against later statements.

It helps a person avoid late payments and manage utilisation, two things that matter to credit health. It does **not** predict or guarantee any change in a credit score.

## How

Next.js, React and strict TypeScript; a calculation engine in integer paise with no framework dependencies; route handlers with Zod validation; PostgreSQL through Prisma; Vitest and Playwright.

## Access

There is **no hosted link**. The application runs locally from the source archive; see README.md. It needs Node.js and PostgreSQL, takes four commands, and opens at http://localhost:3100.

**Reviewer path (about three minutes):** "Show me an example" → open "What if my salary comes late?" and slide to 7 days → open "What if I split the money differently?" → "What if I get a surprise expense?", ₹5,000 → back to the split, "Fix it for me" → "Save my plan" → "I paid this". Then try "Enter my details" with your own made-up figures.

## Limitations

All data is fictional. No bank, card issuer or bureau is connected and no money moves. Reporting dates are estimates from a fixed set of rules. Interest and fees are not modelled. Demo sessions are not user accounts. Tested on Windows in Google Chrome at desktop, tablet and 360 px mobile widths.
