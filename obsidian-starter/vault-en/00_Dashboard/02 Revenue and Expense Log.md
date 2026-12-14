---
type: ledger
cssclasses:
  - solo
  - wide
---
# 💰 Revenue and Expense Log

> [!tip] One row per event, not per month
> Every invoice you send and every business expense you pay gets one row. This file is the single source of truth for 01 Monthly Command Center, [[02 Unpaid Invoices]], 04 Receipt Log and 05 Year at a Glance. If a number anywhere else disagrees with this table, this table wins.

## How to add a row

1. Click in the last row and press `Enter` (or use the **Add row** button in Live Preview).
2. Fill `date` as `YYYY-MM-DD`, `month` as `YYYY-MM`, and keep `type` to `invoice` or `expense`.
3. `amount` is the number on the document. `withheld` is what the payer kept. `net` is what reached your account.

## Ledger

| date | month | type | client / vendor | description | amount | withheld | net | category | status | note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2027-01-05 | 2027-01 | invoice | Acme Studio | Brand refresh, phase 1 | 3000 | 66 | 2934 | design | paid | paid 2027-01-19 |
| 2027-01-08 | 2027-01 | expense | Figma | Annual seat | 144 | 0 | 144 | software | paid |  |
| 2027-01-12 | 2027-01 | invoice | Nordwind GmbH | Landing page copy | 1200 | 0 | 1200 | copywriting | sent | due 2027-02-11 |
|  |  |  |  |  |  |  |  |  |  |  |

> [!warning] Keep the sample rows until you have real ones
> They show how withholding, `net` and `status` fit together. Delete them the day you log your first real invoice — the dashboards will look empty until then, which is correct.

## Field rules

| Field | Rule |
| --- | --- |
| `type` | `invoice` for money in, `expense` for money out. Nothing else. |
| `status` | invoice: `draft`, `sent`, `paid`, `overdue`. expense: `paid`, `due`. |
| `withheld` | Tax the client kept at source. Leave `0` when nothing was withheld. |
| `net` | `amount − withheld` for invoices, `amount` for expenses. |
| `category` | Use only values from 05 Expense Categories so the year-end totals mean something. |
| `month` | `YYYY-MM` of the `date` column. Copy it down; do not leave it blank. |

## Monthly totals (requires Dataview)

```dataview
TABLE WITHOUT ID month AS "Month", round(sum(amount)) AS "Invoiced", round(sum(withheld)) AS "Withheld", round(sum(net)) AS "Net"
FROM "00_Dashboard"
WHERE type = "invoice" AND month
GROUP BY month
SORT month DESC
```

```dataview
TABLE WITHOUT ID month AS "Month", category AS "Category", round(sum(amount)) AS "Spent"
FROM "00_Dashboard"
WHERE type = "expense" AND month
GROUP BY month, category
SORT month DESC
```

## Year to date (requires Dataview)

```dataview
TABLE WITHOUT ID
  round(sum(choice(type = "invoice", amount, 0))) AS "Invoiced",
  round(sum(choice(type = "expense", amount, 0))) AS "Spent",
  round(sum(choice(type = "invoice", net, 0)) - sum(choice(type = "expense", amount, 0))) AS "Cash margin"
FROM "00_Dashboard"
WHERE type
```
