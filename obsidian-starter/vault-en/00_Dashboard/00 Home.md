---
type: dashboard
cssclasses:
  - solo
  - dashboard
tags:
  - dashboard
---
# 🏠 Solo Business Home (Starter)

> [!tip] The 10-minute Monday
> 1. Log last week's money in [[02 Revenue and Expense Log]].
> 2. Chase everything past its due date in [[02 Unpaid Invoices]].
> 3. Move `reserve_rate`% of what arrived into the tax account → [[03 Tax Reserve Tracker]].

## This month

| Metric | Value | Source |
| --- | --- | --- |
| Invoiced | 0 | `type: invoice` rows |
| Received | 0 | rows with a `paid_on` date |
| Expenses | 0 | `type: expense` rows |
| Tax set aside | 0 | [[03 Tax Reserve Tracker]] |
| Owed to me | 0 | [[02 Unpaid Invoices]] |
| Net kept | 0 | received − expenses − tax |

## The one habit that matters

**Every payment received, same day: log it, then move 30% to the tax account.**
Not at month end. Not when the bill arrives. The same day.

## Open invoices (requires Dataview)

```dataview
TABLE WITHOUT ID file.link AS "Invoice", client AS "Client", amount AS "Amount", due AS "Due", status AS "Status"
FROM "10_Projects_Clients"
WHERE type = "invoice" AND status != "paid"
SORT due ASC
```

## Templates

- `Templates: Insert template` → **Daily Note**, **Client**, **Invoice**

## Want the whole system?

This starter is 7 files of a 45-note vault: monthly and quarterly dashboards, a pipeline board, rate card rules, tax and deduction checklists, grant and tender trackers, and the full property schema.

→ **https://meriadol.gumroad.com/l/solopreneur-vault-2027** ($19)
