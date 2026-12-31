// Optional cleanup: erase the old Mero Kotha number that used to be filled in
// on every listing. The site already hides it, so this only tidies the stored
// data. Numbers that were typed in on the listing form are left alone.
//
// (This script used to do the opposite and put that number on every listing.)
//
// Run from the backend folder:  node scripts/migrate-broker-phone.js

const dotenv = require('dotenv');
const path = require('path');
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const { OLD_SITE_PHONE } = require('../config/contactPhone');

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    const result = await Listing.updateMany(
      { contactPhone: OLD_SITE_PHONE, contactPhoneFromOwner: { $ne: true } },
      { $set: { contactPhone: '' } }
    );

    console.log(`Removed the old number from ${result.modifiedCount} listing(s)`);
  } catch (err) {
    console.error('Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
