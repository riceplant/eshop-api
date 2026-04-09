const express = require("express");
const NodeCache = require("node-cache");

const app = express();
const cache = new NodeCache({ stdTTL: 21600 }); // Cache for 6 hours

const PORT = process.env.PORT || 3000;

// Supported regions with their country codes
const SUPPORTED_REGIONS = {
  US: "US",
  GB: "GB",
  DE: "DE",
  FR: "FR",
  JP: "JP",
  AU: "AU",
  CA: "CA",
  ES: "ES",
  IT: "IT",
  NL: "NL",
};

// Fetch prices from Nintendo eShop API
async function fetchEshopPrices(ids, country = "US", lang = "en") {
  const idsParam = Array.isArray(ids) ? ids.join(",") : ids;
  const url = `https://api.ec.nintendo.com/v1/price?country=${country}&lang=${lang}&ids=${idsParam}`;

  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; EshopPriceAPI/1.0)",
    },
  });

  if (!response.ok) {
    throw new Error(`Nintendo API responded with status ${response.status}`);
  }

  return response.json();
}

// GET /prices/:gameId - Single game price
app.get("/prices/:gameId", async (req, res) => {
  const { gameId } = req.params;
  const country = (req.query.country || "US").toUpperCase();
  const lang = req.query.lang || "en";

  if (!SUPPORTED_REGIONS[country]) {
    return res.status(400).json({
      error: `Unsupported country. Supported: ${Object.keys(SUPPORTED_REGIONS).join(", ")}`,
    });
  }

  const cacheKey = `price_${gameId}_${country}`;
  const cached = cache.get(cacheKey);

  if (cached) {
    return res.json({ ...cached, cached: true });
  }

  try {
    const data = await fetchEshopPrices(gameId, country, lang);
    const priceInfo = data.prices?.[0];

    if (!priceInfo) {
      return res.status(404).json({ error: "Game not found on eShop" });
    }

    const result = {
      gameId,
      country,
      title: priceInfo.title_id,
      regularPrice: priceInfo.regular_price || null,
      discountPrice: priceInfo.discount_price || null,
      salesStatus: priceInfo.sales_status,
      onSale: !!priceInfo.discount_price,
      cached: false,
      fetchedAt: new Date().toISOString(),
    };

    cache.set(cacheKey, result);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /prices - Multiple games at once (up to 50)
// Query: ?ids=70010000000025,70010000000123&country=US
app.get("/prices", async (req, res) => {
  const { ids, country = "US", lang = "en" } = req.query;

  if (!ids) {
    return res.status(400).json({ error: "Missing required query param: ids" });
  }

  const idList = ids.split(",").map((id) => id.trim()).slice(0, 50); // Max 50
  const upperCountry = country.toUpperCase();

  if (!SUPPORTED_REGIONS[upperCountry]) {
    return res.status(400).json({
      error: `Unsupported country. Supported: ${Object.keys(SUPPORTED_REGIONS).join(", ")}`,
    });
  }

  // Check cache for each ID
  const results = {};
  const uncachedIds = [];

  for (const id of idList) {
    const cacheKey = `price_${id}_${upperCountry}`;
    const cached = cache.get(cacheKey);
    if (cached) {
      results[id] = { ...cached, cached: true };
    } else {
      uncachedIds.push(id);
    }
  }

  // Fetch uncached ones in a single batch request
  if (uncachedIds.length > 0) {
    try {
      const data = await fetchEshopPrices(uncachedIds, upperCountry, lang);

      for (const priceInfo of data.prices || []) {
        const id = String(priceInfo.title_id);
        const result = {
          gameId: id,
          country: upperCountry,
          regularPrice: priceInfo.regular_price || null,
          discountPrice: priceInfo.discount_price || null,
          salesStatus: priceInfo.sales_status,
          onSale: !!priceInfo.discount_price,
          cached: false,
          fetchedAt: new Date().toISOString(),
        };

        cache.set(`price_${id}_${upperCountry}`, result);
        results[id] = result;
      }
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  res.json({ prices: results, total: Object.keys(results).length });
});

// GET /prices/:gameId/compare - Compare price across regions
app.get("/prices/:gameId/compare", async (req, res) => {
  const { gameId } = req.params;
  const regions = (req.query.regions || "US,GB,DE,JP,AU")
    .split(",")
    .map((r) => r.trim().toUpperCase())
    .filter((r) => SUPPORTED_REGIONS[r]);

  try {
    const fetchPromises = regions.map(async (country) => {
      const cacheKey = `price_${gameId}_${country}`;
      const cached = cache.get(cacheKey);
      if (cached) return { country, ...cached, cached: true };

      try {
        const data = await fetchEshopPrices(gameId, country);
        const priceInfo = data.prices?.[0];
        if (!priceInfo) return { country, available: false };

        const result = {
          gameId,
          country,
          regularPrice: priceInfo.regular_price || null,
          discountPrice: priceInfo.discount_price || null,
          salesStatus: priceInfo.sales_status,
          onSale: !!priceInfo.discount_price,
          available: priceInfo.sales_status !== "not_found",
          cached: false,
          fetchedAt: new Date().toISOString(),
        };

        cache.set(cacheKey, result);
        return result;
      } catch {
        return { country, available: false, error: "Failed to fetch" };
      }
    });

    const allPrices = await Promise.all(fetchPromises);

    // Find cheapest available price
    const available = allPrices.filter((p) => p.available !== false && p.regularPrice);
    const cheapest = available.sort((a, b) => {
      const priceA = parseFloat((a.discountPrice || a.regularPrice)?.amount || 999999);
      const priceB = parseFloat((b.discountPrice || b.regularPrice)?.amount || 999999);
      return priceA - priceB;
    })[0];

    res.json({
      gameId,
      cheapest: cheapest?.country || null,
      prices: allPrices,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /cache/clear - Clear the cache (protect this in production!)
app.delete("/cache", (req, res) => {
  cache.flushAll();
  res.json({ message: "Cache cleared" });
});

// GET /health
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    cacheKeys: cache.keys().length,
    uptime: process.uptime(),
  });
});

app.listen(PORT, () => {
  console.log(`eShop Price API running on http://localhost:${PORT}`);
});
