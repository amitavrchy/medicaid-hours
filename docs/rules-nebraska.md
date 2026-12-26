# Nebraska Medicaid work requirement

Checked on December 26, 2026 against the federal law and rule. **The Nebraska DHHS website could not be reached from here**, so the points marked "not confirmed" need a call or email to DHHS before any real member uses the app.

Rules are set per state in [states.ts](../backend/src/rules/states.ts). To add a state, add an entry there.

## Who is covered

Adults in the Medicaid expansion group (in Nebraska, Heritage Health Adult). Other Medicaid groups are not subject to the rule. Nebraska began on May 1, 2026. All states must begin by January 1, 2027 unless they get an extension.

## How a month counts

Any one of these is enough (42 CFR 435.552):

- 80 hours of work, community service or a work program, in any mix
- School at least half-time
- Less than half-time school hours added to other hours. One credit hour counts as 12.99 hours a month (3 hours a week for 4.33 weeks).
- Gross income of at least $580 in the month ($7.25 for 80 hours)
- For seasonal workers, an average of at least $580 a month over the six months before

The state checks at each renewal. It chooses how many months between renewals must qualify, with a minimum of one. **The app uses one month for Nebraska. This is not confirmed**: we saw it only in search extracts of DHHS pages. From January 1, 2027, most people in this group renew every six months instead of every year.

The rule asks for one or more qualifying months, not a report every month. The app keeps a monthly record because it is the easiest proof to give.

## Exemptions

Tribal members and people eligible for Indian Health Service; parents and caregivers of a child 13 or younger or of a person with a disability; veterans with a total disability rating; people who are medically frail; pregnancy and the period after; drug or alcohol treatment; people who already meet SNAP or TANF work rules; former foster youth under 26; people in jail or prison, or released within three months; people with Medicare; and anyone under 19. A state may also allow short-term hardship, such as a hospital stay or a declared disaster.

The app asks only for the category. It never asks for a diagnosis.

## When the state sends a letter

States must first try to confirm hours from data they already have. If they cannot, they send a notice of noncompliance.

- The notice counts as received **5 days after its date**, unless the member shows it came later.
- The member then has **30 days, counted from receipt**, to show they qualified or were exempt. Coverage continues during that time.
- If nothing is shown, coverage ends no later than the last day of the following month, after a separate notice and the right to a hearing.

The app counts the day of receipt as day 1. If the letter prints an earlier date, the app uses the printed one.

## How to send proof

We found no public service that lets an outside app send proof to Nebraska. The app builds a PDF packet with a summary, the member's documents and a signature line. The member sends it, then records the date and confirmation number. The app never says that something was sent to the state.

| Way | Status |
|---|---|
| [iServe Nebraska](https://iserve.nebraska.gov) | Not confirmed that it accepts these uploads |
| Phone 855-632-7633 | Not confirmed; the number came from secondary sources |
| Mail | Use the return address on the letter |

## Questions for Nebraska DHHS

1. How many months must qualify between renewals, and which months are checked?
2. Which proof is accepted for work, self-employment, volunteering and school?
3. Which upload, fax, mail and phone channels should members use?
4. Which short-term hardship exemptions does Nebraska allow?
5. Is there a partner programme for clinics and nonprofits that help members report?

## Sources

- [Public Law 119-21, section 71119](https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm), now 42 U.S.C. 1396a(xx)
- [CMS interim final rule, June 3, 2026](https://www.govinfo.gov/content/pkg/FR-2026-06-03/html/2026-11094.htm), 42 CFR 435.550 to 435.563
- [Governor's announcement for Nebraska](https://governor.nebraska.gov/gov-pillen-dr-oz-announce-nebraska-first-nation-pursue-medicaid-work-requirements)
