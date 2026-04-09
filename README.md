# eShop Price API

A lightweight middleware that wraps the Nintendo eShop price endpoint with caching, so your app never hits Nintendo directly.

## Setup

```bash
npm install
npm start
# runs on http://localhost:3000
```

For development with auto-reload:
```bash
npm run dev
```

---

## Endpoints

### Get price for a single game
```
GET /prices/:gameId?country=US
```

**Example:**
```
GET /prices/70010000000025?country=DE
```

**Response:**
```json
{
  "gameId": "70010000000025",
  "country": "DE",
  "regularPrice": { "amount": "59.99", "currency": "EUR", "raw_value": "59.99" },
  "discountPrice": { "amount": "29.99", "currency": "EUR", "raw_value": "29.99", "start_datetime": "...", "end_datetime": "..." },
  "salesStatus": "onsale",
  "onSale": true,
  "cached": false,
  "fetchedAt": "2024-01-15T10:30:00.000Z"
}
```

---

### Get prices for multiple games (batch)
```
GET /prices?ids=ID1,ID2,ID3&country=US
```

Up to 50 IDs per request.

**Example:**
```
GET /prices?ids=70010000000025,70010000000123&country=GB
```

**Response:**
```json
{
  "prices": {
    "70010000000025": { ... },
    "70010000000123": { ... }
  },
  "total": 2
}
```

---

### Compare price across regions
```
GET /prices/:gameId/compare?regions=US,GB,DE,JP,AU
```

Fetches the price in multiple countries simultaneously and tells you which region is cheapest.

**Example:**
```
GET /prices/70010000000025/compare?regions=US,GB,DE,JP
```

**Response:**
```json
{
  "gameId": "70010000000025",
  "cheapest": "JP",
  "prices": [
    { "country": "US", "regularPrice": { "amount": "59.99", "currency": "USD" }, "onSale": false },
    { "country": "JP", "regularPrice": { "amount": "6578", "currency": "JPY" }, "onSale": true },
    ...
  ]
}
```

---

### Health check
```
GET /health
```

Returns server status, number of cached entries, and uptime.

---

### Clear cache
```
DELETE /cache
```

Clears all cached prices. Protect this endpoint in production (e.g. require an API key header).

---

## Supported Countries

`US` `GB` `DE` `FR` `JP` `AU` `CA` `ES` `IT` `NL`

---

## How to find a game's ID

The Nintendo game ID (title ID) is a 14-digit number. You can find it in the eShop URL:

```
https://www.nintendo.com/us/store/products/the-legend-of-zelda-tears-of-the-kingdom-switch/
```

Or from community databases like:
- https://www.nintendo.co.uk (check the URL)
- https://nintendeals.rog.gg (community tracker)

---

## Caching

Prices are cached for **6 hours** by default using in-memory cache (`node-cache`).

To change the cache duration, edit `stdTTL` in `server.js`:
```js
const cache = new NodeCache({ stdTTL: 21600 }); // seconds
```

---

## Deploying for free

You can host this for free on:
- **[Railway](https://railway.app)** — push to GitHub, done
- **[Render](https://render.com)** — free tier available
- **[Fly.io](https://fly.io)** — generous free tier

---

## Example: Calling from your app

```js
// Fetch a single game price
const res = await fetch("https://your-api.railway.app/prices/70010000000025?country=DE");
const data = await res.json();

console.log(data.regularPrice.amount); // "59.99"
console.log(data.onSale);              // true/false
```
