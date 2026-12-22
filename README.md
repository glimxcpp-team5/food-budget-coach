# Food budget coach

A student concept for Swiggy's Food for Thought Challenge, by a team at Great Lakes Institute of Management, Chennai. It is not an official Swiggy product.

The coach turns monthly food money into a safe amount for each week. When an order goes over, it offers three ways to make it fit: share the delivery, swap the dish or eat at the mess.

- `index.html`: the app. Open it on its own to use sample menus.
- `server.mjs`: runs the app on your laptop with live Swiggy data.

## Swiggy MCP tools

| Tool | Used for |
|---|---|
| `get_food_orders` | Totals and dates of past orders, if the student opts in |
| `get_addresses` | Where to deliver |
| `search_restaurants` | Which restaurants are open, and delivery times |
| `search_menu` | Dishes and prices |
| `fetch_food_coupons` | Offers at a restaurant |

Shared drops and checkout are simulated. Cart and ordering tools are blocked, so no real order can be placed.

## Run the prototype with live Swiggy menus

You need Node 18 or newer (nodejs.org). There is nothing else to install.

1. Open a terminal in this folder.
2. Run `node server.mjs`
3. Open http://localhost:3000
4. Click **Sign in to Swiggy** and sign in on Swiggy's own page. Do this before you start recording.
5. Click **Set budget**, then **Find**. The log on the left should say **live**.

It uses your default saved Swiggy address, so set that to campus first. The app never shows the address or phone number, and it cannot place an order or change your cart.

If **Track my own Swiggy orders** is ticked, it reads the totals and dates of your latest orders, so your real spending appears on screen and in any recording. Untick it to type an amount instead.

### If it does not work

- **Sign-in fails:** open `index.html` directly. It runs on sample menus and says so on screen.
- **Port 3000 is busy:** stop the other program that is using it. Swiggy must accept the address you sign in from.
- **No dishes appear:** restaurants near campus may be closed. Try `biryani` in the evening.

The live connection follows Swiggy's published documentation and was tested against a stand-in server, not Swiggy itself.
