# Bluecrest staff guide

Sign in at the private staff address (the `VITE_STAFF_PATH` value, for example `/office-7k2q9`). It is not linked anywhere on the website, so bookmark it. What you see in the menu depends on your role.

| Role | Can do |
|---|---|
| Super Admin | Everything: prices, staff, riders, payments, refunds, settings |
| Administrator / Secretary | See all bookings, approve, reject, cancel, see payments, customers, riders and the SMS log |
| Dispatcher | See paid and approved bookings, assign riders, update delivery status |
| Rider | Uses the rider app (/rider): only their own deliveries |

Super Admin can change what Administrators and Dispatchers may do under **Roles and permissions**.

---

## 1. Setting up locations and prices (Super Admin)
Customers can only book what you set up here. Nothing is filled in for you.

Open **Pricing**.
1. **Locations**: add each area you pick up from or deliver to, and choose its city (Port Harcourt or Lagos). Use names customers know.
2. **Parcel types**: add the kinds or sizes you price differently (for example small, medium, large). The description is shown to customers.
3. **Routes and prices**: click **Add route**, choose *From* and *To*. Routes are one-way; tick "Also add the return route" if you serve both directions. Then type a price in naira in each parcel-type box and press **Save**.

Good to know:
- A customer can book only when the route, both locations, the parcel type and the price are all **active**.
- **Deactivate** stops new bookings. It never changes existing bookings.
- Changing a price never changes bookings already made: each booking keeps the price it was booked at.
- Deliveries *within Lagos* stay off until you switch them on with **Settings → Delivery → Allow deliveries within Lagos**.
- Every change is recorded in the **Audit log** with who made it, and the old and new price.
- Check your work in the public **Prices** page (the delivery cost calculator).

## 2. Registering riders (Super Admin)
**Riders → Register rider**: name, email (used to sign in), phone, a temporary password (10+ characters), and optionally vehicle and plate number.
Give the rider their email and temporary password; they sign in at the private staff address, land in the rider app, and should change the password under **Profile**.

To stop a rider: open them and press **Deactivate**. If they still have active deliveries you must reassign those first. A deactivated rider is signed out immediately.
**Reset password** signs them out everywhere.

## 3. A booking from start to finish
1. **Customer books** on the website: picks areas and parcel type, sees the price, enters details, confirms, and gets a tracking number. They get an SMS (if SMS is set up).
2. **Customer pays** with Paystack. When Paystack confirms, the booking moves to **Payment confirmed** automatically. Nobody can set this by hand from the status menu.
   - If they paid by bank transfer or cash instead, a Super Admin opens the booking and uses **Record manual payment** (method, reference, note). This is audit-logged.
3. **Approve**: open the booking (Bookings, filter "Payment confirmed") and press **Approve**. The Approve button only appears once payment is confirmed.
   - **Reject** (before approval) or **Cancel** (later) need a reason; the customer sees it on the tracking page.
4. **Assign a rider**: in **Dispatch** (works well on a phone), bookings without a rider are at the top in red. Tap **Assign**, then tap a rider. The booking moves to *Awaiting pickup*. Use **Reassign** to change rider; the old rider loses access straight away.
5. **Rider delivers** in the rider app: *Confirm pickup → In transit → Arrived at destination → Out for delivery → Delivered* (with a confirmation step). If something goes wrong they **Report failed delivery** with a reason.
6. **After a failed delivery** the office decides: from the booking page set *Out for delivery* again (retry), *Awaiting pickup*, or cancel.
7. The customer can follow every step on **Track parcel**, and receives SMS at the main steps.

## 4. Payments and refunds
**Payments** lists every payment attempt. Use the filter **Needs attention** to see failed or abandoned payments and anything needing a refund.
- *Abandoned* or *failed* means the customer did not finish paying. They can try again from the tracking page; it reuses the same booking.
- **Refunds are made in the Paystack dashboard (or by bank transfer), not in this system.** The system only tracks them:
  - A paid booking that is cancelled or rejected shows **refund required**. Refund the customer in Paystack, then open the booking and press **Mark as refunded**.
  - If a customer accidentally paid twice, the second payment shows **refund needed** on the Payments page. Refund it in Paystack, then press **Mark refunded** on that payment.
  - A payment flagged "Mismatch" means Paystack reported a different amount or currency from the booking. It was **not** accepted. Check it in Paystack before doing anything.
- A yellow banner says when Paystack is in **test mode** (no real money) or not configured.

## 5. SMS
**SMS log** shows every message: *sent*, *failed* (with the reason) or *skipped* (SMS switched off, that message type switched off, or no SMS provider configured).
Switch SMS or individual message types on and off in **Settings → Notifications**. A failed SMS never stops a booking or a delivery update.

## 6. Customers
**Customers** lists everyone who has booked (found by name, phone or email), with all their bookings. Customers do not have accounts; they are recognised by phone number.

## 7. Homepage counters and customer reviews (Super Admin)
- **Settings → Homepage counters**: the homepage shows "Deliveries handled" and "Team members and riders". These are live: every order marked Delivered and every active staff or rider account counts. Enter a starting number for anything before this website (for example deliveries done over WhatsApp), and it is added on top. Untick the box to hide the counters.
- **Settings → Customer reviews**: add up to 12 real reviews (name as the customer agreed to be shown, the review, stars, and where it came from). Only use real reviews, with the customer's permission. The reviews section is hidden when the list is empty.

- **Settings → Images**: replace the website's pictures with your own photos: the homepage main photo, the "Need a hand?" picture and the header picture of each page (About, Services, Prices, Track, Contact, Book). Each service's picture is under **Settings → Services**. Upload, check the preview, then press **Save changes**. "Use default" brings the original picture back. Photos are shrunk automatically before upload (JPEG, PNG or WebP; up to 3 MB after shrinking). Uploaded images are kept in the database, so they survive redeploys.

## 8. Daily routine (suggested)
- Morning: Bookings filtered by *Payment confirmed* → approve; Dispatch → assign.
- During the day: Dispatch for anything in red; Payments → *Needs attention*.
- End of day: check *Delivery failed* bookings and refunds due.
