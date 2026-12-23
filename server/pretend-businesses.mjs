// Starts each pretend business's own system, on this computer only, and says how to reach it.
import { randomBytes } from 'node:crypto';
import { shops } from '../src/core/shops.ts';
import { airlineBusiness } from './airline.mjs';
import { makeAirlineAPI } from './airline-api.mjs';
import { shopBusiness } from './shop.mjs';
import { makeShopAPI } from './shop-api.mjs';

/** The businesses for makeAI, by id, and `stop`. */
export async function startPretendBusinesses({ now, fetch } = {}) {
  const servers = [];
  const start = async (make) => {
    const key = randomBytes(24).toString('hex');
    const server = make(key);
    servers.push(server);
    await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
    return { url: `http://127.0.0.1:${server.address().port}`, key, now, fetch };
  };
  const businesses = { airline: airlineBusiness(await start((key) => makeAirlineAPI({ key, now }))) };
  for (const shop of shops) businesses[shop.id] = shopBusiness({ shop, ...(await start((key) => makeShopAPI({ id: shop.id, key, now }))) });
  return { businesses, stop: () => servers.forEach((server) => { server.closeAllConnections(); server.close(); }) };
}
