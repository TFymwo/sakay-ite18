# Sakay instructor demo

[Open the website](https://enrolled-worldwide-toll-configured.trycloudflare.com) · [Open administrator Swagger](https://enrolled-worldwide-toll-configured.trycloudflare.com/api/docs/) · [Check API health](https://enrolled-worldwide-toll-configured.trycloudflare.com/api/health)

This is a temporary HTTPS preview. The separate demo database contains synthetic test records. Keep the host computer awake with Docker, the gateway and the tunnel running for the presentation. Restarting the quick tunnel creates a different URL.

## Demonstration

1. In one browser session, create a driver account with invented contact details. Use [the synthetic PDF](Sakay-Synthetic-Upload.pdf) in each of the three evidence slots. Complete the vehicle fields with a new test plate.
2. In Swagger, use POST /api/auth/login with role admin and the separately shared reviewer credentials. Use Authorize with the returned token. List pending applications, download a sample file and accept or reject the matching attempt with the review route.
3. In the driver session, verify the decision. For a rejection, submit a corrected attempt. After approval, open Ride Requests and go online with browser location permission.
4. In a separate browser session, create a passenger account and choose two nearby Butuan locations. Proceed to the summary, wait for the backend fare, and confirm.
5. In the driver account, accept the correct passenger's request, then choose Arrived, Start Ride, and End Trip. For cash, confirm receipt. The passenger can refresh or wait for payment state to update, then rate the trip.
6. The backend also supports simulated wallet success and failure. No real payment is charged.

Nearby dispatch uses the driver's recent browser location. Choose a pickup within 10 km of that location. Use invented contact details and the synthetic upload for all classroom demonstrations. Share the reviewer password privately.

