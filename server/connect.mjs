// Calls to a business's own system, and small things its AI's lookups share.
export class BusinessProblem extends Error {
  constructor(code) { super(code); this.code = code; }
}

export const connect = ({ url, key, fetch: get = fetch }) => async (path, { query = {}, body, once } = {}) => {
  let response;
  try {
    response = await get(`${url}${path}?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined))}`, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10_000), headers: { 'x-api-key': key, 'content-type': 'application/json', ...(once && { 'idempotency-key': once }) }, ...(body && { body: JSON.stringify(body) }),
    });
    if (response.ok) return await response.json();
  } catch { throw new BusinessProblem('business'); }
  throw new BusinessProblem(response.status === 409 ? 'changed' : 'business');
};

export const tool = (name, description, properties = {}) => ({ name, description, strict: true, input_schema: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
export const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day ?? '') && Number.isFinite(Date.parse(day));
export const dayAfter = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
export const clockOf = (time) => { const [hour, minutes] = time.split(':').map(Number); return `${hour % 12 || 12}:${String(minutes).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`; };
