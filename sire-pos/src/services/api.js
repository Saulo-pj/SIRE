export { API_URL } from '../../../shared/web/session.js';
import { request } from '../../../shared/web/session.js';
export const getActiveTrip = () => request('/trips/active');
export const getTariffs = () => request('/tariffs');
export const getState = () => request('/pos/state');
export const selectFare = baseFare => request('/trips/fare', { baseFare });
export const validateCard = ({ cardId }) => request('/pay', { cardId, source: 'card' });
