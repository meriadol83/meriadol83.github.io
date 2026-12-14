---
type: dashboard
cssclasses:
  - solo
reserve_rate: 30
reserved_ytd: 0
tax_paid_ytd: 0
year: 2027
---
# 🏦 Tax Reserve Tracker

> [!abstract] The rule
> **Every payment you receive, move `reserve_rate`% into a separate account the same day.** Not at month end, not when the tax bill arrives — the same day. This note tracks whether that actually happened.

At a `reserve_rate` of **30%**, a 3,000 invoice that arrives as 2,934 net puts **880** in the tax account and leaves 2,054 for the business.

## Set your rate

| Situation | Typical reserve | Why |
| --- | --- | --- |
| Steady freelance income, one country, expenses under 20% | 25% | Income tax plus local surtax, small buffer |
| Mixed clients, some withholding at source | 30% | Covers the gap between withholding and your real rate |
| High income, several income types, VAT-registered | 35% | Top brackets plus VAT you collected but have not remitted |
| First year, no idea yet | 35% | Over-reserving is a refund; under-reserving is a debt |

Change `reserve_rate` in the front matter above and the guidance below still applies — the vault does not recalculate, you do.

## Monthly set-aside log

| month | cash received | reserved (target) | actually moved | shortfall | account |
| --- | --- | --- | --- | --- | --- |
| 2027-01 | 0 | 0 | 0 | 0 |  |
| 2027-02 | 0 | 0 | 0 | 0 |  |
| 2027-03 | 0 | 0 | 0 | 0 |  |
| 2027-04 | 0 | 0 | 0 | 0 |  |
| 2027-05 | 0 | 0 | 0 | 0 |  |
| 2027-06 | 0 | 0 | 0 | 0 |  |
| 2027-07 | 0 | 0 | 0 | 0 |  |
| 2027-08 | 0 | 0 | 0 | 0 |  |
| 2027-09 | 0 | 0 | 0 | 0 |  |
| 2027-10 | 0 | 0 | 0 | 0 |  |
| 2027-11 | 0 | 0 | 0 | 0 |  |
| 2027-12 | 0 | 0 | 0 | 0 |  |

## Running balance

| | Amount |
| --- | --- |
| Reserved year to date | 0 |
| Paid out for tax this year | 0 |
| **Sitting in the tax account** | **0** |
| Next known bill (from 00 Tax Calendar 2027) | — |
| Buffer after that bill | 0 |

## When a bill lands

1. Note the bill amount and due date in 02 Decision Log — one line is enough.
2. Pay from the tax account, never the operating account.
3. Record the payment here (`tax_paid_ytd`) and the matching row in 04 Receipt Log.
4. If the buffer after the bill is negative, write the reason below and cut one expense line this month.

### Bill notes

- 

---

## Live totals (requires Dataview)

```dataview
TABLE WITHOUT ID round(sum(net)) AS "Cash received YTD", round(sum(withheld)) AS "Withheld YTD"
FROM "00_Dashboard"
WHERE type = "invoice" AND paid_on
```
