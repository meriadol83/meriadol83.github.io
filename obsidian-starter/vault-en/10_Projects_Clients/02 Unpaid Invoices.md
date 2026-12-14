---
type: dashboard
cssclasses:
  - solo
  - wide
---
# 🧾 Unpaid Invoices

Money you have already earned. This page is a task list, not an anxiety log.

## Aging buckets

| Bucket | Amount | Count | Action |
| --- | --- | --- | --- |
| Not due yet | 0 | 0 | Nothing. Diary the due date. |
| 1–14 days late | 0 | 0 | One short, friendly reminder with the invoice attached |
| 15–30 days late | 0 | 0 | Call, not email. Confirm the invoice reached the right person. |
| 31–60 days late | 0 | 0 | Written notice with a payment date, pause new work |
| 61+ days late | 0 | 0 | Decision: payment plan, interest, collection, or write-off |
| **Total open** | **0** | **0** |  |

## Open invoices

| Invoice | Client | Amount | Issued | Due | Days late | Last chased | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- |
|  |  | 0 |  |  | 0 |  |  |

## The three messages that get paid

> [!example] 1. Day 1 late — friendly
> Hi {name} — invoice {number} for {amount} was due {date}. Attached again in case it got buried. Anything you need from me to get it processed?

> [!example] 2. Day 15 late — specific
> Hi {name} — invoice {number} ({amount}) is 15 days past due. Can you confirm the payment date, or tell me if it is sitting with someone in finance I should contact?

> [!example] 3. Day 31 late — consequences
> Hi {name} — invoice {number} ({amount}) is now 31 days past due. Under our terms, work is paused until the account is current. I can hold {project} for you until {date}; after that I need to release the slot.

## Prevention, which is cheaper than chasing

- [ ] Deposit on every new client (30–50%) — recorded on the [[Invoice]] note
- [ ] Due date written on the invoice itself, not only in email
- [ ] Invoice sent the day the work is delivered, not at month end
- [ ] Payment method and reference on the invoice (bank details, card link)
- [ ] One named contact who owns payment approve

## Written off this year

| Invoice | Client | Amount | Why | What I changed |
| --- | --- | --- | --- | --- |
|  |  | 0 |  |  |

---

## Live aging (requires Dataview)

```dataview
TABLE WITHOUT ID file.link AS "Invoice", client AS "Client", amount AS "Amount", due AS "Due", status AS "Status"
FROM "10_Projects_Clients"
WHERE type = "invoice" AND status != "paid"
SORT due ASC
```
