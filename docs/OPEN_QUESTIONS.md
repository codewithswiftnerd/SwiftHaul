# Open business questions

Nothing below has been assumed silently. "Default" is what the system does until you decide.

1. **Delivery prices and locations.** Not provided. Default: the system starts empty; enter them under Pricing. Which Port Harcourt and Lagos areas should be bookable, and at what prices?
2. **Parcel categories.** Default: admin-defined categories, one price per route and category. Which categories do you use?
3. **Other cities (Delta State, Abuja from the original site).** Default: only Port Harcourt and Lagos areas can be created, matching the stated operating area. Adding another city is a small code and database change.
4. **10% first-order discount** from the original site. Default: not implemented. Confirm if it should exist and how it applies.
5. **Intra-Lagos deliveries.** Default: off (Settings → Delivery).
6. **Refunds** when a paid booking is rejected or cancelled, or paid twice. Default: flagged "refund required" / "refund needed"; staff refund in the Paystack dashboard and then mark it refunded. Should any part be non-refundable?
7. **Recipient details.** Default: optional recipient name and phone; SMS goes to the customer (booker) only. Should the recipient also get "out for delivery" / "delivered" SMS?
8. **SMS provider.** Default: `none` (logged as skipped). Termii is implemented; you need an account, an approved sender ID and the `dnd` route activated. Messages are about 150–200 characters (possibly 2 SMS each).
9. **Paying without an email.** Paystack requires an email, so customers without one are asked for it at payment time (used for the receipt only). Acceptable, or should staff collect payment manually for them?
10. **Who approves.** Default: Super Admin and Administrator approve; only Super Admin and Dispatcher assign riders (Administrator can be given "orders.assign" under Roles).
11. **After a failed delivery** the rider cannot retry by themselves; the office decides the next step. Should riders be allowed to retry directly?
12. **Legal pages, FAQ, services, opening hours and company details** are drafts carried over from the original site. They need your review (liability, delivery times, prohibited items, cancellations, data retention).
