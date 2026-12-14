---
type: client
status: lead
rate: 0
terms: Net 14
contact: 
since: "{{date:YYYY-MM-DD}}"
last_contact: "{{date:YYYY-MM-DD}}"
tags:
  - client
---
# {{title}}

| | |
| --- | --- |
| Status | lead |
| Rate | 0 |
| Terms | Net 14 |
| Main contact |  |
| Invoice email |  |
| Since | {{date:YYYY-MM-DD}} |

## How they found me

- 

## What they buy

| Service | Price | Frequency |
| --- | --- | --- |
|  | 0 |  |

## How they like to be told bad news

> 

## History

| Date | What happened |
| --- | --- |
| {{date:YYYY-MM-DD}} | First contact |

## Projects

```dataview
TABLE WITHOUT ID file.link AS "Project", status AS "Status", fee AS "Fee", due AS "Due"
FROM "10_Projects_Clients"
WHERE type = "project" AND client = this.file.name
```

## Invoices

```dataview
TABLE WITHOUT ID file.link AS "Invoice", amount AS "Amount", due AS "Due", status AS "Status"
FROM "10_Projects_Clients"
WHERE type = "invoice" AND client = this.file.name
```

## Notes

- 
