---
type: invoice
number: "INV-{{date:YYYY}}-000"
client: 
project: 
date: "{{date:YYYY-MM-DD}}"
month: "{{date:YYYY-MM}}"
amount: 0
currency: USD
withheld: 0
net: 0
due: 
paid_on: 
status: draft
tags:
  - invoice
---
# Invoice INV-{{date:YYYY}}-000

| From | To |
| --- | --- |
| {your name}<br>{address}<br>{tax number} | {client}<br>{address} |

**Invoice number:** INV-{{date:YYYY}}-000
**Issue date:** {{date:YYYY-MM-DD}}
**Due date:** 
**Reference:** 

## Work billed

| # | Description | Period | Amount |
| --- | --- | --- | --- |
| 1 |  |  | 0 |
| | **Subtotal** | | **0** |
| | Tax / VAT | | 0 |
| | **Total** | | **0** |
| | Withheld at source | | 0 |
| | **Amount due** | | **0** |

## Payment details

- Bank: 
- Account name: 
- Account number / IBAN: 
- Reference to quote: 

## Terms

Payment due within 14 days of the issue date. Late payment may pause work on current projects. Please quote the invoice number with the transfer.

---

## Internal

- [ ] Number is unique and follows the sequence
- [ ] Client name matches the contract
- [ ] Due date is on the invoice, not only in email
- [ ] Sent date: ____ · Sent to: ____
- [ ] Logged in [[02 Revenue and Expense Log]]
- [ ] `withheld` and `net` recalculated
