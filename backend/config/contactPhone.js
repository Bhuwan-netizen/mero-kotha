// Rules for the contact phone shown publicly on a listing. It is always a
// number the owner typed in for that listing, never their account phone.

// Until December 2026 every listing was saved with this Mero Kotha number
// instead of the owner's. Listings that still hold it are treated as having no
// contact number until their owner adds one.
const OLD_SITE_PHONE = '9815910188';

// Clean up a submitted phone number. Returns '' if it isn't a valid Nepali
// mobile (98XXXXXXXX) or landline (023-XXXXXX) number, with or without +977.
const parseContactPhone = (raw) => {
  if (typeof raw !== 'string') return '';
  const phone = raw.replace(/[\s().-]/g, '');
  return /^(\+?977)?(\d{10}|0?\d{8})$/.test(phone) ? phone : '';
};

const isOldSitePhone = (phone) => String(phone || '').endsWith(OLD_SITE_PHONE);

module.exports = { OLD_SITE_PHONE, parseContactPhone, isOldSitePhone };
