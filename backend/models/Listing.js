const mongoose = require('mongoose');
const { isOldSitePhone } = require('../config/contactPhone');

const ListingSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Please add a title for your rental space'],
      trim: true,
      maxlength: [100, 'Title cannot be more than 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Please add a description of the space'],
    },
    municipality: {
      type: String,
      required: [true, 'Please select the municipality / rural municipality'],
      trim: true,
    },
    ward: {
      type: Number,
      required: [true, 'Please specify the ward number'],
      min: [1, 'Ward number must be at least 1'],
      max: [15, 'Ward number cannot be more than 15'],
    },
    // Tole / chowk / detailed area within the ward (e.g. "Anarmani Chowk").
    location: {
      type: String,
      required: [true, 'Please add the tole / area location'],
      trim: true,
    },
    propertyType: {
      type: String,
      enum: ['Room', 'Flat', 'Apartment', 'House', 'Shutter/Shop', 'Hostel'],
      required: [true, 'Please select the property type'],
      default: 'Room',
    },
    furnishing: {
      type: String,
      enum: ['Furnished', 'Semi-furnished', 'Unfurnished', ''],
      default: '',
    },
    bedrooms: {
      type: Number,
      min: 0,
      default: 0,
    },
    bathrooms: {
      type: Number,
      min: 0,
      default: 0,
    },
    amenities: {
      type: [String],
      default: [],
    },
    preferredTenant: {
      type: String,
      enum: ['Any', 'Family', 'Bachelor', 'Students', 'Office'],
      default: 'Any',
    },
    isNegotiable: {
      type: Boolean,
      default: false,
    },
    price: {
      type: Number,
      required: [
        function() { return !this.isNegotiable; },
        'Please specify rent price per month or mark it as negotiable'
      ],
    },
    images: {
      type: [String],
      validate: [
        (val) => val.length <= 2,
        'You can upload up to 2 images only',
      ],
      default: [],
    },
    contactName: {
      type: String,
      required: [true, 'Please add a contact person name'],
    },
    // Entered by the owner for this listing and shown publicly. Not required
    // here because older listings have none; the routes require it whenever an
    // owner creates or edits a listing.
    contactPhone: {
      type: String,
      default: '',
    },
    // True once contactPhone was typed in on the listing form, as opposed to
    // the site number that used to be filled in automatically.
    contactPhoneFromOwner: {
      type: Boolean,
      default: false,
    },
    // Every new listing must be reviewed by an admin before it appears
    // publicly. Owners can still see their own pending/rejected listings
    // from their Dashboard.
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    // Optional note from the admin explaining a rejection.
    rejectionReason: {
      type: String,
      default: '',
    },
    // Admin-controlled "rented/booked" flag. Rented listings stay publicly
    // visible but show a red "Rented" label. Toggled from the Admin Panel.
    isRented: {
      type: Boolean,
      default: false,
    },
    rentedAt: {
      type: Date,
      default: null,
    },
    // Admin "boost" (a.k.a. Featured). Boosted listings are pinned to the
    // top of every listings page/filter combination on the site until an
    // admin turns the boost back off - there is no automatic expiry.
    isBoosted: {
      type: Boolean,
      default: false,
    },
    // When the boost was (most recently) turned on. Used to order multiple
    // boosted listings (most recently boosted first) and is cleared when
    // the boost is turned off.
    boostedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      // Applies to every API response: never send out the old site number
      // that was filled in automatically.
      transform: (doc, ret) => {
        if (!ret.contactPhoneFromOwner && isOldSitePhone(ret.contactPhone)) {
          ret.contactPhone = '';
        }
        delete ret.contactPhoneFromOwner;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('Listing', ListingSchema);
