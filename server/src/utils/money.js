/** Money is always integer kobo in the database and the API. These helpers are for messages only. */
export const formatNaira = (kobo) => `NGN ${(Number(kobo) / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
